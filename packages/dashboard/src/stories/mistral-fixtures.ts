import type { MistralSignIn, MistralSignInStatus, TumpelApi } from "../api/port";

const STARTED = Date.parse("2026-11-15T14:02:11+01:00");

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
  expiresAt: "2026-11-15T14:12:11.715877+01:00",
};

export const EXCHANGING: MistralSignInStatus = { state: "Exchanging", exchangeDueAt: "2026-11-15T14:04:11+01:00" };

export const COMPLETED: MistralSignInStatus = { state: "Completed", completedAt: "2026-11-15T14:03:11+01:00" };

export const DENIED: MistralSignInStatus = {
  state: "Failed",
  reason: "Denied",
  detail: "The sign-in was denied on the Mistral page. Start a new sign-in and approve it.",
  failedAt: "2026-11-15T14:03:11+01:00",
};

export const mistralFakes = (
  status: MistralSignInStatus = AWAITING_SIGN_IN,
): Pick<TumpelApi, "signInToMistral" | "getMistralSignIn"> => {
  let secretSetId = "";
  return {
    signInToMistral: async (body) => {
      secretSetId = body.secretSetId;
      return mistralSignIn(secretSetId, AWAITING_SIGN_IN);
    },
    getMistralSignIn: async () => mistralSignIn(secretSetId, status),
  };
};
