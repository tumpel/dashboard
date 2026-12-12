import type { MistralSignIn, MistralSignInStatus, TumpelApi } from "../api/port";

const STARTED = Date.parse("2026-12-07T23:20:44+00:00");

export const mistralSignIn = (secretSetId: string, status: MistralSignInStatus): MistralSignIn => ({
  mistralSignInId: "msi_placeholder01",
  tenantId: "tnt_placeholder01",
  principalId: "prn_placeholder01",
  secretSetId,
  status,
  createdAt: STARTED,
  updatedAt: STARTED,
});

export const AWAITING_SIGN_IN: MistralSignInStatus = {
  state: "AwaitingSignIn",
  signInUrl: "https://console.mistral.ai/vibe/sign-in?process_id=placeholder&complete_token=placeholder",
  expiresAt: "2099-12-07T23:30:44.715877+00:00",
};

export const EXCHANGING: MistralSignInStatus = { state: "Exchanging", exchangeDueAt: "2099-12-07T23:22:00+00:00" };

export const COMPLETED: MistralSignInStatus = { state: "Completed", completedAt: "2026-12-07T23:22:00+00:00" };

export const DENIED: MistralSignInStatus = {
  state: "Failed",
  reason: "Denied",
  detail: "The sign-in was denied on the Mistral page. Start a new sign-in and approve it.",
  failedAt: "2026-12-07T23:22:00+00:00",
};

export const mistralFakes = (): Pick<TumpelApi, "signInToMistral" | "getMistralSignIn"> => ({
  signInToMistral: async (body) => mistralSignIn(body.secretSetId, AWAITING_SIGN_IN),
  getMistralSignIn: async () => mistralSignIn("sst_placeholder02", AWAITING_SIGN_IN),
});
