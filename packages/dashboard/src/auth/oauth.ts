import { OAuthErrorSchema, OAuthTokenSchema, ProblemSchema, WhoamiSchema } from "@tumpel/schemas";
import { z } from "zod";
import { answerWithin, REQUEST_LIMIT_MS } from "../api/answer-within.ts";
import type { AuthPort, Failure, SignInOutcome } from "../api/port";
import { forgetAllSignIns, forgetSignIn, readSignIns, storageOf, writeSignIn } from "./token-store.ts";

const CLIENT_ID = "tumpel-dashboard";
const CALLBACK_PATH = "/auth/callback";
const PENDING_PREFIX = "tumpel.signin.";
const EARLY_REFRESH_MS = 30_000;

const PendingSignInSchema = z.object({ verifier: z.string(), returnPath: z.string() });

type OAuthToken = z.infer<typeof OAuthTokenSchema>;

interface HeldToken {
  token: string;
  expiresAt: number;
}

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const randomUrlSafe = (): string => base64Url(crypto.getRandomValues(new Uint8Array(32)));

const challengeOf = async (verifier: string): Promise<string> =>
  base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));

const unreachable = (what: string): Failure => ({
  kind: "Unreachable",
  detail: `${what} got no response from the control plane.`,
});

const refused = (title: string, detail: string, fix: string): Failure => ({
  kind: "Problem",
  status: 400,
  problem: { code: "InvalidRequest", title, detail, fix },
});

type Answer = { ok: true; status: number; body: unknown } | { ok: false; failure: Failure };

const send = (what: string, url: string, init: RequestInit): Promise<Answer> =>
  answerWithin(REQUEST_LIMIT_MS, (signal) => fetch(url, { ...init, signal })).then(
    async (response): Promise<Answer> => ({
      ok: true,
      status: response.status,
      body: await response.json().catch(() => null),
    }),
    (): Answer => ({ ok: false, failure: unreachable(what) }),
  );

const oauthRefusal = (status: number, body: unknown): Failure => {
  const error = OAuthErrorSchema.safeParse(body);
  return error.success
    ? refused(
        "Sign-in did not finish",
        `The control plane refused the sign-in: ${error.data.error}, ${error.data.error_description}.`,
        "Sign in again. If it fails twice, report it.",
      )
    : { kind: "Unexpected", status, detail: "The control plane answered the sign-in with an unexpected body." };
};

const answerFailure = (what: string, status: number, body: unknown): Failure => {
  const problem = ProblemSchema.safeParse(body);
  if (problem.success) return { kind: "Problem", status, problem: problem.data };
  const error = OAuthErrorSchema.safeParse(body);
  if (error.success) {
    return refused(
      `${what} was refused`,
      `The control plane answered ${error.data.error}: ${error.data.error_description}.`,
      "Retry. If it keeps failing, report it.",
    );
  }
  return { kind: "Unexpected", status, detail: `${what} answered ${status} with an unexpected body.` };
};

const formPost = (what: string, url: string, params: Record<string, string>): Promise<Answer> =>
  send(what, url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });

export type TokenLookup = { kind: "Token"; token: string } | { kind: "None" } | { kind: "Failed"; failure: Failure };

const tokenKey = (tenantId: string, signedInAt: number): string => JSON.stringify([tenantId, signedInAt]);

export const createAuth = (
  apiOrigin: string,
  dashboardOrigin: string,
): AuthPort & { accessToken(tenantId: string): Promise<TokenLookup> } => {
  const redirectUri = `${dashboardOrigin}${CALLBACK_PATH}`;
  const held = new Map<string, HeldToken>();
  const refreshing = new Map<string, Promise<TokenLookup>>();

  const hold = (key: string, token: OAuthToken): void => {
    held.set(key, { token: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 });
  };

  const refresh = async (tenantId: string, signedInAt: number): Promise<TokenLookup> =>
    await navigator.locks.request(`tumpel.refresh.${tenantId}`, async (): Promise<TokenLookup> => {
      const stored = readSignIns()[tenantId];
      if (stored?.signedInAt !== signedInAt) return { kind: "None" };
      const answer = await formPost("The token refresh", `${apiOrigin}/oauth/token`, {
        grant_type: "refresh_token",
        refresh_token: stored.refreshToken,
        client_id: CLIENT_ID,
      });
      if (readSignIns()[tenantId]?.signedInAt !== signedInAt) return { kind: "None" };
      if (!answer.ok) return { kind: "Failed", failure: answer.failure };
      const key = tokenKey(tenantId, signedInAt);
      const token = OAuthTokenSchema.safeParse(answer.body);
      if (token.success) {
        writeSignIn({ ...stored, refreshToken: token.data.refresh_token });
        hold(key, token.data);
        return { kind: "Token", token: token.data.access_token };
      }
      const error = OAuthErrorSchema.safeParse(answer.body);
      if (error.success && error.data.error === "invalid_grant") {
        forgetSignIn(tenantId);
        held.delete(key);
        return { kind: "None" };
      }
      return { kind: "Failed", failure: answerFailure("The token refresh", answer.status, answer.body) };
    });

  const accessToken = async (tenantId: string): Promise<TokenLookup> => {
    const stored = readSignIns()[tenantId];
    if (stored === undefined) return { kind: "None" };
    const { signedInAt } = stored;
    const key = tokenKey(tenantId, signedInAt);
    const current = held.get(key);
    if (current !== undefined && current.expiresAt - EARLY_REFRESH_MS > Date.now()) {
      return { kind: "Token", token: current.token };
    }
    const pending = refreshing.get(key) ?? refresh(tenantId, signedInAt).finally(() => refreshing.delete(key));
    refreshing.set(key, pending);
    const result = await pending;
    return readSignIns()[tenantId]?.signedInAt === signedInAt ? result : { kind: "None" };
  };

  const signIn = async (returnPath: string): Promise<Failure> => {
    const session = storageOf("sessionStorage");
    if (session === null) {
      return refused(
        "Sign-in needs session storage",
        "This browser blocks site data for the dashboard, so the sign-in cannot keep its state.",
        "Allow site data for this origin, then sign in again.",
      );
    }
    const verifier = randomUrlSafe();
    const state = randomUrlSafe();
    session.setItem(`${PENDING_PREFIX}${state}`, JSON.stringify({ verifier, returnPath }));
    const authorize = new URL(`${apiOrigin}/oauth/authorize`);
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      code_challenge: await challengeOf(verifier),
      code_challenge_method: "S256",
      state,
    }).toString();
    window.location.assign(authorize.toString());
    return new Promise<Failure>(() => undefined);
  };

  const finishSignIn = async (params: URLSearchParams): Promise<SignInOutcome> => {
    const error = params.get("error");
    if (error !== null) {
      return {
        ok: false,
        failure: refused(
          "Sign-in did not finish",
          `The control plane answered ${error}: ${params.get("error_description") ?? "no description"}.`,
          "Sign in again. If it fails twice, report it.",
        ),
      };
    }
    const state = params.get("state") ?? "";
    const key = `${PENDING_PREFIX}${state}`;
    const session = storageOf("sessionStorage");
    const pending = PendingSignInSchema.safeParse(JSON.parse(session?.getItem(key) ?? "null"));
    session?.removeItem(key);
    if (!pending.success) {
      return {
        ok: false,
        failure: refused(
          "Sign-in did not finish",
          "The sign-in answer does not match a sign-in this browser started.",
          "Sign in again from this browser tab.",
        ),
      };
    }
    if (params.get("iss") !== apiOrigin) {
      return {
        ok: false,
        failure: refused(
          "Sign-in did not finish",
          `The sign-in answer came from ${params.get("iss") ?? "an unnamed issuer"}, not ${apiOrigin}.`,
          "Sign in again. If it fails twice, report it.",
        ),
      };
    }
    const exchanged = await formPost("The token exchange", `${apiOrigin}/oauth/token`, {
      grant_type: "authorization_code",
      code: params.get("code") ?? "",
      code_verifier: pending.data.verifier,
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
    });
    if (!exchanged.ok) return exchanged;
    const token = OAuthTokenSchema.safeParse(exchanged.body);
    if (!token.success) return { ok: false, failure: oauthRefusal(exchanged.status, exchanged.body) };
    const asked = await send("The whoami call", `${apiOrigin}/v1/whoami`, {
      headers: { authorization: `Bearer ${token.data.access_token}` },
    });
    if (!asked.ok) return asked;
    const whoami = WhoamiSchema.safeParse(asked.body);
    if (!whoami.success) {
      return {
        ok: false,
        failure: { kind: "Unexpected", status: asked.status, detail: "whoami answered without a tenant." },
      };
    }
    const tenantId = whoami.data.tenant.tenantId;
    const signedInAt = Date.now();
    writeSignIn({
      tenantId,
      tenantName: whoami.data.tenant.name,
      email: whoami.data.principal.email,
      refreshToken: token.data.refresh_token,
      signedInAt,
    });
    hold(tokenKey(tenantId, signedInAt), token.data);
    return { ok: true, tenantId, returnPath: pending.data.returnPath };
  };

  const revoke = async (refreshToken: string): Promise<Failure | null> => {
    const answer = await formPost("The sign-out", `${apiOrigin}/oauth/revoke`, {
      token: refreshToken,
      token_type_hint: "refresh_token",
      client_id: CLIENT_ID,
    });
    if (!answer.ok) return answer.failure;
    return answer.status === 200 ? null : answerFailure("The sign-out", answer.status, answer.body);
  };

  const signOut = async (): Promise<Failure | null> => {
    const stored = Object.values(readSignIns());
    forgetAllSignIns();
    held.clear();
    const failures = await Promise.all(stored.map(({ refreshToken }) => revoke(refreshToken)));
    return failures.find((failure) => failure !== null) ?? null;
  };

  return {
    accessToken,
    signIn,
    finishSignIn,
    signedInTenants: () =>
      Object.values(readSignIns()).map(({ tenantId, tenantName, email }) => ({ tenantId, tenantName, email })),
    signOut,
  };
};
