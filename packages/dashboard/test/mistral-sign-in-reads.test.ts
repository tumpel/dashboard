import assert from "node:assert/strict";
import { test } from "node:test";
import type { MistralSignIn, MistralSignInStatus } from "../src/api/port.ts";
import { nextSignInReadIn, SIGN_IN_READ_MS } from "../src/mistral-sign-in.ts";

const signIn = (status: MistralSignInStatus): MistralSignIn => ({
  mistralSignInId: "msi_a",
  tenantId: "tnt_a",
  principalId: "prn_a",
  secretSetId: "sst_a",
  status,
  createdAt: 1,
  updatedAt: 1,
});

test("a sign-in is read every 3 seconds while it waits or exchanges, and stops when it ends", () => {
  const waiting = signIn({
    state: "AwaitingSignIn",
    signInUrl: "https://console.mistral.ai/vibe/sign-in?process_id=a&complete_token=b",
    expiresAt: "2026-12-07T23:30:44.715877+00:00",
  });
  const exchanging = signIn({ state: "Exchanging", exchangeDueAt: "2026-12-07T23:22:00Z" });
  const completed = signIn({ state: "Completed", completedAt: "2026-12-07T23:22:00Z" });
  const failed = signIn({
    state: "Failed",
    reason: "Denied",
    detail: "The sign-in was denied on the Mistral page. Start a new sign-in and approve it.",
    failedAt: "2026-12-07T23:22:00Z",
  });
  assert.equal(nextSignInReadIn({ status: "success", data: waiting }), SIGN_IN_READ_MS);
  assert.equal(nextSignInReadIn({ status: "success", data: exchanging }), SIGN_IN_READ_MS);
  assert.equal(nextSignInReadIn({ status: "success", data: completed }), false);
  assert.equal(nextSignInReadIn({ status: "success", data: failed }), false);
});

test("a failed read stops the reads until the person checks again", () => {
  const waiting = signIn({ state: "Exchanging", exchangeDueAt: "2026-12-07T23:22:00Z" });
  assert.equal(nextSignInReadIn({ status: "error", data: waiting }), false);
  assert.equal(nextSignInReadIn({ status: "pending", data: undefined }), false);
});
