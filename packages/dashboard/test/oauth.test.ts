import assert from "node:assert/strict";
import { after, test } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { createAuth } from "../src/auth/oauth.ts";
import { readSignIns, writeSignIn } from "../src/auth/token-store.ts";

const locks = navigator.locks;
GlobalRegistrator.register({ url: "http://localhost/" });
Object.defineProperty(navigator, "locks", { value: locks });

after(() => GlobalRegistrator.unregister());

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
