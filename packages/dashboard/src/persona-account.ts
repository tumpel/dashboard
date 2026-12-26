import type { HarnessCatalogEntry, SecretSet } from "./api/port";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";
import { PROVIDER_LABELS } from "./catalog.ts";
import { heldCredentials, knownKeys } from "./credentials.ts";
import { overlaps } from "./secret-wizard.ts";

type Credential = HarnessCatalogEntry["credentials"][number];

export interface Account {
  label: string;
  secretSet: SecretSet;
  expiresAt: string | null;
}

const KIND_LABELS: Record<Credential["kind"], string> = {
  ApiKey: "API key",
  SubscriptionToken: "subscription",
  CredentialFile: "login",
  Unrecognised: "account",
};

const accountLabel = ({ provider, kind }: Pick<Credential, "provider" | "kind">): string =>
  `${PROVIDER_LABELS[provider]} ${KIND_LABELS[kind]}`;

export const accountsOf = (
  entry: Pick<HarnessCatalogEntry, "credentials" | "credentialChoice">,
  secretSets: readonly SecretSet[],
): Account[] => {
  const matched = heldCredentials(entry.credentials, secretSets.flatMap(knownKeys));
  const used =
    entry.credentialChoice === "CatalogOrder"
      ? matched.slice(0, 1)
      : matched.filter(
          ({ accepted }, index) =>
            matched.findIndex((other) => other.accepted.provider === accepted.provider) === index,
        );
  return used.flatMap(({ accepted, key }) =>
    secretSets
      .filter((secretSet) => secretSet.keys.includes(key))
      .map((secretSet) => ({
        label: accountLabel(accepted),
        secretSet,
        expiresAt: key.kind === "SubscriptionToken" ? key.expiresAt : null,
      })),
  );
};

export const contentsOf = (secretSet: SecretSet): string => {
  const keys = knownKeys(secretSet);
  const accounts = keys.flatMap((key) => (key.kind === "Variable" ? [] : [accountLabel(key)]));
  const variables = keys.length - accounts.length;
  const counted = variables === 0 ? [] : [variables === 1 ? "1 variable" : `${variables} variables`];
  const unknown = keys.length < secretSet.keys.length ? [UNRECOGNISED_LABEL] : [];
  return [...accounts, ...counted, ...unknown].join(", ") || "Empty";
};

export const setsReplacedBy = (secretSet: SecretSet, chosen: readonly SecretSet[]): SecretSet[] =>
  chosen.filter((other) => knownKeys(other).some((key) => knownKeys(secretSet).some((added) => overlaps(key, added))));
