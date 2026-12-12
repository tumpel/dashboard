import { type QueryKey, queryOptions, skipToken } from "@tanstack/react-query";
import type { MistralSignInFailureReason, TumpelApi } from "./api/port.ts";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";

const SIGN_IN_READ_MS = 3000;

export const MISTRAL_KEY_NAME = "MISTRAL_API_KEY";

export const SIGN_IN_FAILURE_TITLES: Record<MistralSignInFailureReason, string> = {
  Unrecognised: UNRECOGNISED_LABEL,
  Expired: "The sign-in ran out of time",
  Denied: "The sign-in was denied",
  KeyNotStored: "The key was not stored",
  Failed: "Mistral Vibe sign-in failed",
};

const SIGN_INS = "mistralSignIns";

export const mistralSignInKey = (tenantId: string, mistralSignInId: string) =>
  [tenantId, SIGN_INS, mistralSignInId] as const;

export const notMistralSignIn = ({ queryKey }: { queryKey: QueryKey }): boolean => queryKey[1] !== SIGN_INS;

export const mistralSignInOptions = (
  api: Pick<TumpelApi, "getMistralSignIn">,
  tenantId: string,
  mistralSignInId: string | null,
) =>
  queryOptions({
    queryKey: mistralSignInKey(tenantId, mistralSignInId ?? ""),
    queryFn: mistralSignInId === null ? skipToken : () => api.getMistralSignIn(mistralSignInId),
    refetchInterval: ({ state }) =>
      state.status !== "error" &&
      (state.data?.status.state === "AwaitingSignIn" || state.data?.status.state === "Exchanging")
        ? SIGN_IN_READ_MS
        : false,
  });
