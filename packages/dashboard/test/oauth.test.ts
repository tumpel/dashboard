import assert from "node:assert/strict";
import { test } from "node:test";
import { createAuth } from "../src/auth/oauth.ts";
import { readSignIns, writeSignIn } from "../src/auth/token-store.ts";

Object.defineProperty(globalThis, "window", { value: globalThis });

test("a stored sign-in without a timestamp reads as zero", () => {
  const legacy = { tenantId: "tenant-a", tenantName: "Tenant A", email: "person@example.com", refreshToken: "old" };
  localStorage.setItem("tumpel.signins", JSON.stringify({ "tenant-a": legacy }));
  assert.deepEqual(readSignIns(), { "tenant-a": { ...legacy, signedInAt: 0 } });
});

test("a refresh started before re-login cannot return a token or overwrite the new sign-in", async (t) => {
  const signIn = {
    tenantId: "tenant-a",
    tenantName: "Tenant A",
    email: "person@example.com",
    refreshToken: "old",
    signedInAt: 1,
  };
  writeSignIn(signIn);
  const started = Promise.withResolvers<void>();
  const reply = Promise.withResolvers<Response>();
  t.mock.method(globalThis, "fetch", () => {
    started.resolve();
    return reply.promise;
  });
  const auth = createAuth("https://api.example.com", "http://localhost");
  const pending = auth.accessToken("tenant-a");
  await Promise.race([started.promise, pending.then(() => assert.fail("the refresh did not start"))]);

  const replacement = { ...signIn, refreshToken: "new", signedInAt: 2 };
  writeSignIn(replacement);
  reply.resolve(
    Response.json({
      token_type: "Bearer",
      access_token: "old-access",
      refresh_token: "rotated-old",
      expires_in: 3600,
      scope: "",
    }),
  );

  assert.deepEqual(await pending, { kind: "None" });
  assert.deepEqual(readSignIns()["tenant-a"], replacement);
});

test("a token refresh the control plane never answers ends after 15 seconds and keeps the sign-in", async (t) => {
  const signIn = {
    tenantId: "tenant-a",
    tenantName: "Tenant A",
    email: "person@example.com",
    refreshToken: "kept",
    signedInAt: 3,
  };
  writeSignIn(signIn);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const started = Promise.withResolvers<AbortSignal>();
  t.mock.method(globalThis, "fetch", (_url: string, { signal }: { signal: AbortSignal }) => {
    started.resolve(signal);
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  });
  const pending = createAuth("https://api.example.com", "http://localhost").accessToken("tenant-a");
  const signal = await started.promise;
  t.mock.timers.tick(14_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await pending, {
    kind: "Failed",
    failure: { kind: "Unreachable", detail: "The token refresh got no response from the control plane." },
  });
  assert.deepEqual(readSignIns()["tenant-a"], signIn);
});
