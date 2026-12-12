import { queryOptions, skipToken } from "@tanstack/react-query";
import { failureOf, type MistralSignIn, type MistralSignInFailureReason, type TumpelApi } from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";

export const SIGN_IN_READ_MS = 3000;

export const MISTRAL_KEY_NAME = "MISTRAL_API_KEY";

export const SIGN_IN_FAILURE_TITLES: Record<MistralSignInFailureReason, string> = {
  Unrecognised: UNRECOGNISED_LABEL,
  Expired: "The sign-in ran out of time",
  Denied: "The sign-in was denied",
  KeyNotStored: "The key was not stored",
  Failed: "Mistral Vibe sign-in failed",
};

export const mistralSignInKey = (tenantId: string, mistralSignInId: string) =>
  [tenantId, "mistralSignIns", mistralSignInId] as const;

export const nextSignInReadIn = (state: { status: string; data: MistralSignIn | undefined }): number | false => {
  if (state.status === "error" || state.data === undefined) return false;
  const live = state.data.status.state === "AwaitingSignIn" || state.data.status.state === "Exchanging";
  return live ? SIGN_IN_READ_MS : false;
};

export const mistralSignInOptions = (
  api: Pick<TumpelApi, "getMistralSignIn">,
  tenantId: string,
  mistralSignInId: string | null,
) =>
  queryOptions({
    queryKey: mistralSignInKey(tenantId, mistralSignInId ?? ""),
    queryFn: mistralSignInId === null ? skipToken : () => api.getMistralSignIn(mistralSignInId),
    refetchInterval: ({ state }) => nextSignInReadIn(state),
  });

export const mistralUnavailable = (error: unknown): boolean => {
  const failure = failureOf(error);
  return failure.kind === "Problem" && failure.problem.code === "MistralUnavailable";
};
