import type { ProblemSchema } from "@tumpel/schemas";
import type { z } from "zod";
import type { HarnessCatalogEntry, SecretKey, SecretSet } from "./api/port";

type AcceptedCredential = HarnessCatalogEntry["credentials"][number];
type KnownKey = Exclude<SecretKey, { kind: "Unrecognised" }>;

export const knownKeys = ({ keys }: Pick<SecretSet, "keys">): KnownKey[] =>
  keys.flatMap((key) => (key.kind === "Unrecognised" ? [] : [key]));

export interface HeldCredential {
  accepted: AcceptedCredential;
  key: KnownKey;
}

export type CredentialRefusal =
  | { kind: "NoCredential"; accepted: AcceptedCredential[] }
  | { kind: "Unsupported"; name: string; credentialKind: string; supported: string[] }
  | { kind: "Expired"; name: string; expiresAt: string };

export type CredentialCheck = ({ kind: "Usable" } & HeldCredential) | CredentialRefusal;

export type CredentialProblem = z.infer<typeof ProblemSchema>;

const LOGIN_FILE_VARIABLES = ["CODEX_AUTH_JSON", "GEMINI_OAUTH_CREDS_JSON"];

export const isLoginFile = ({ kind, name }: KnownKey): boolean =>
  kind === "CredentialFile" || (kind === "Variable" && LOGIN_FILE_VARIABLES.includes(name));

const providedBy = (accepted: AcceptedCredential, key: KnownKey): boolean =>
  key.kind !== "Variable" &&
  key.provider !== "Unrecognised" &&
  key.provider === accepted.provider &&
  key.kind === accepted.kind;

export const heldCredentials = (accepted: AcceptedCredential[], keys: readonly KnownKey[]): HeldCredential[] =>
  accepted.flatMap((each) => {
    const file = each.kind === "CredentialFile";
    const named = keys.find((key) => key.name === each.variable && isLoginFile(key) === file);
    const key = named ?? (file ? undefined : keys.find((other) => providedBy(each, other)));
    return key === undefined ? [] : [{ accepted: each, key }];
  });

export const checkCredential = (
  accepted: AcceptedCredential[],
  keys: readonly KnownKey[],
  now: number,
): CredentialCheck => {
  const [held] = heldCredentials(accepted, keys);
  if (held === undefined) {
    for (const key of keys) {
      if (key.kind === "Variable") continue;
      const supported = accepted.filter((each) => each.provider === key.provider).map((each) => each.kind);
      if (supported.length > 0) return { kind: "Unsupported", name: key.name, credentialKind: key.kind, supported };
    }
    return { kind: "NoCredential", accepted };
  }
  const { key } = held;
  if (key.kind === "SubscriptionToken" && Date.parse(key.expiresAt) <= now) {
    return { kind: "Expired", name: key.name, expiresAt: key.expiresAt };
  }
  return { kind: "Usable", ...held };
};

export const credentialProblem = (
  refusal: CredentialRefusal,
  owner: string,
  harness: string,
  retry: string,
): CredentialProblem => {
  if (refusal.kind === "NoCredential") {
    return {
      code: "NoCredential",
      title: "No provider credential",
      detail: `${owner} holds no credential ${harness} reads: ${refusal.accepted.map(({ kind, provider }) => `a ${kind} for ${provider}`).join(", or ")}`,
      fix: `Add one of those to a secret set it holds, then ${retry}`,
    };
  }
  if (refusal.kind === "Unsupported") {
    return {
      code: "CredentialKindUnsupported",
      title: "Credential kind not accepted by the harness",
      detail: `${owner} holds ${refusal.name}, a ${refusal.credentialKind}, and ${harness} accepts only ${refusal.supported.join(", ")}`,
      fix: `Replace ${refusal.name} with a ${refusal.supported.join(" or ")} in its secret set, then ${retry}`,
    };
  }
  return {
    code: "CredentialExpired",
    title: "Subscription token expired",
    detail: `subscription token ${refusal.name} of ${owner} expired at ${refusal.expiresAt}`,
    fix: `Write a fresh token and its expiresAt to the secret set that holds it, then ${retry}`,
  };
};
