import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { KnownSecretSet } from "../api/port";
import { UNRECOGNISED_LABEL } from "../api/wording";
import { ConnectSection, type ConnectState } from "../components/connect-section";
import { ProblemBlock, ProblemCard } from "../components/problem-block";
import { Button } from "../components/ui/button";
import { useTenantApi } from "../context";
import {
  MISTRAL_KEY_NAME,
  mistralSignInKey,
  mistralSignInOptions,
  mistralUnavailable,
  SIGN_IN_FAILURE_TITLES,
} from "../mistral-sign-in";
import { keys } from "../queries";
import { timeLeft, useNow } from "./claude-setup";
import { Status } from "./setup/parts";

const button = "justify-self-start max-sm:h-12 max-sm:w-full";

const FinishWithin = ({ expiresAt }: { expiresAt: string }) => {
  const now = useNow();
  return <p className="text-sm text-muted-foreground">Finish within {timeLeft(expiresAt, now)}.</p>;
};

export const MistralSignInStep = ({ tenantId, secretSet }: { tenantId: string; secretSet: KnownSecretSet }) => {
  const api = useTenantApi(tenantId);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [mistralSignInId, setMistralSignInId] = useState<string | null>(null);
  const start = useMutation({
    onMutate: () => setMistralSignInId(null),
    mutationFn: () => api.signInToMistral({ secretSetId: secretSet.secretSetId }),
    onSuccess: (signIn) => {
      queryClient.setQueryData(mistralSignInKey(tenantId, signIn.mistralSignInId), signIn);
      setMistralSignInId(signIn.mistralSignInId);
    },
  });
  const read = useQuery(mistralSignInOptions(api, tenantId, mistralSignInId));
  const status = mistralSignInId === null ? undefined : read.data?.status;
  const holdsKey = secretSet.keys.some((key) => key.name === MISTRAL_KEY_NAME);
  const begin = () => start.mutate();
  const close = () => {
    start.reset();
    setMistralSignInId(null);
  };
  const closeButton = (
    <Button type="button" variant="link" className="h-auto justify-self-start p-0" onClick={close}>
      Close
    </Button>
  );

  const state = ((): ConnectState => {
    if (start.isPending) return "SettingUp";
    if (mistralSignInId !== null && read.isError) return "Unchanged";
    if (status?.state === "Completed") return "Connected";
    if (status?.state === "Failed") return "Failed";
    if (status !== undefined) return "SettingUp";
    return holdsKey ? "Connected" : "NotConnected";
  })();

  const body = (): ReactNode => {
    if (start.isPending || status === undefined) {
      return (
        <>
          <p className="text-sm">Sign in with your Mistral account. Your key is stored here as {MISTRAL_KEY_NAME}.</p>
          {holdsKey && <p className="text-sm">Replaces the {MISTRAL_KEY_NAME} this set holds.</p>}
          {start.isError && mistralUnavailable(start.error) && (
            <p role="alert" className="text-sm font-semibold">
              Mistral did not start a sign-in. Try again later.
            </p>
          )}
          {start.isError && !mistralUnavailable(start.error) && <ProblemBlock error={start.error} />}
          <Button className={button} disabled={start.isPending} aria-busy={start.isPending} onClick={begin}>
            {start.isPending ? "Starting the sign-in..." : "Sign in to Mistral Vibe"}
          </Button>
        </>
      );
    }
    if (read.isError) {
      return <ProblemBlock error={read.error} onRetry={() => void read.refetch()} retryLabel="Check again" />;
    }
    if (status.state === "AwaitingSignIn") {
      return (
        <>
          <p className="text-sm">Open this link and approve the sign-in. This page updates by itself.</p>
          <Button variant="outline" className={button} asChild>
            <a href={status.signInUrl} target="_blank" rel="noreferrer">
              Open the Mistral sign-in page
              <ExternalLinkIcon aria-hidden />
            </a>
          </Button>
          <FinishWithin expiresAt={status.expiresAt} />
          {closeButton}
        </>
      );
    }
    if (status.state === "Exchanging") {
      return (
        <>
          <Status kind="Waiting" title="Saving your Mistral Vibe key." />
          {closeButton}
        </>
      );
    }
    if (status.state === "Completed") {
      return (
        <>
          <Status kind="Done" title="Mistral Vibe key saved.">
            The secret set holds {MISTRAL_KEY_NAME}.
          </Status>
          <Button
            className={button}
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: keys.secretSet(tenantId, secretSet.secretSetId) });
              void queryClient.invalidateQueries({ queryKey: keys.secretSets(tenantId) });
              void navigate({
                to: "/t/$tenantId/secrets/$secretSetId",
                params: { tenantId, secretSetId: secretSet.secretSetId },
              });
            }}
          >
            Done
          </Button>
        </>
      );
    }
    if (status.state === "Failed") {
      return (
        <ProblemCard
          wording={{
            title: SIGN_IN_FAILURE_TITLES[status.reason],
            detail: status.detail,
            fix: "The secret set is unchanged.",
          }}
          onRetry={begin}
          retryLabel="Start a new sign-in"
        />
      );
    }
    return (
      <>
        <Status kind="Waiting" title={UNRECOGNISED_LABEL} />
        {closeButton}
      </>
    );
  };

  return (
    <ConnectSection label="Mistral Vibe sign-in" state={state}>
      {body()}
      <p aria-live="polite" className="sr-only">
        {status?.state === "Completed" ? "Mistral Vibe key saved." : ""}
      </p>
    </ConnectSection>
  );
};
