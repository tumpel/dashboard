import type { HarnessCatalogEntry, SecretKey, SecretSet } from "./api/port";
import { UNRECOGNISED_LABEL } from "./api/wording.ts";

type Credential = HarnessCatalogEntry["credentials"][number];
type KnownKey = Exclude<SecretKey, { kind: "Unrecognised" }>;

export interface Account {
  label: string;
  secretSet: SecretSet;
  expiresAt: string | null;
}

const PROVIDER_LABELS: Record<Credential["provider"], string> = {
  Anthropic: "Anthropic",
  OpenAi: "OpenAI",
  Mistral: "Mistral",
  Google: "Google",
  OpenRouter: "OpenRouter",
  TypeSafe: "TypeSafe",
  Unrecognised: UNRECOGNISED_LABEL,
};

const KIND_LABELS: Record<Credential["kind"], string> = {
  ApiKey: "API key",
  SubscriptionToken: "subscription",
  CredentialFile: "login",
  Unrecognised: "account",
};

const accountLabel = ({ provider, kind }: Pick<Credential, "provider" | "kind">): string =>
  `${PROVIDER_LABELS[provider]} ${KIND_LABELS[kind]}`;

export const knownKeys = (secretSet: SecretSet): KnownKey[] =>
  secretSet.keys.flatMap((key) => (key.kind === "Unrecognised" ? [] : [key]));

export const accountsOf = (
  entry: Pick<HarnessCatalogEntry, "credentials" | "credentialChoice">,
  secretSets: readonly SecretSet[],
): Account[] => {
  const held = secretSets.flatMap((secretSet) => knownKeys(secretSet).map((key) => ({ secretSet, key })));
  const matched = entry.credentials.flatMap((credential) => {
    const found =
      held.find(({ key }) => key.name === credential.variable) ??
      held.find(
        ({ key }) => key.kind !== "Variable" && key.kind === credential.kind && key.provider === credential.provider,
      );
    return found === undefined ? [] : [{ credential, ...found }];
  });
  const used =
    entry.credentialChoice === "CatalogOrder"
      ? matched.slice(0, 1)
      : matched.filter(
          ({ credential }, index) =>
            matched.findIndex((other) => other.credential.provider === credential.provider) === index,
        );
  return used.map(({ credential, secretSet, key }) => ({
    label: accountLabel(credential),
    secretSet,
    expiresAt: key.kind === "SubscriptionToken" ? key.expiresAt : null,
  }));
};

export const contentsOf = (secretSet: SecretSet): string => {
  const keys = knownKeys(secretSet);
  const accounts = keys.flatMap((key) => (key.kind === "Variable" ? [] : [accountLabel(key)]));
  const variables = keys.length - accounts.length;
  const counted = variables === 0 ? [] : [variables === 1 ? "1 variable" : `${variables} variables`];
  return [...accounts, ...counted].join(", ") || "Empty";
};

const clashes = (left: SecretSet, right: SecretSet): boolean =>
  knownKeys(left).some((key) =>
    knownKeys(right).some(
      (other) =>
        key.name === other.name ||
        (key.kind !== "Variable" && other.kind !== "Variable" && key.provider === other.provider),
    ),
  );

export const replacedBy = (secretSet: SecretSet, chosen: readonly SecretSet[]): SecretSet[] =>
  chosen.filter((other) => clashes(secretSet, other));

export const withSecretSet = (secretSet: SecretSet, chosen: readonly SecretSet[]): string[] => {
  const replaced = replacedBy(secretSet, chosen);
  return [...chosen.filter((other) => !replaced.includes(other)), secretSet].map((set) => set.secretSetId);
};
