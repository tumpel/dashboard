import type { HarnessCatalogEntry, KnownSecretKey, ModelProvider, SecretMemberUpdate, SecretValue } from "./api/port";

export type CredentialKind = "ApiKey" | "SubscriptionToken";

const FIRST = [
  "fumble",
  "wobble",
  "jiggle",
  "bramble",
  "giggle",
  "noodle",
  "pebble",
  "muddle",
  "snuggle",
  "doodle",
  "waffle",
  "tumble",
  "crumble",
  "dazzle",
  "puzzle",
  "sprinkle",
];

const SECOND = [
  "bumble",
  "otter",
  "teapot",
  "badger",
  "pickle",
  "marble",
  "biscuit",
  "puffin",
  "kettle",
  "turnip",
  "wombat",
  "pancake",
  "lantern",
  "mitten",
  "beetle",
  "sprocket",
];

const pick = (words: readonly string[], roll: number): string =>
  words[Math.floor(roll * words.length)] ?? words[0] ?? "";

export const suggestName = (roll: () => number): string => `${pick(FIRST, roll())}-${pick(SECOND, roll())}`;

const pasted = (kind: HarnessCatalogEntry["credentials"][number]["kind"]): kind is CredentialKind =>
  kind === "ApiKey" || kind === "SubscriptionToken";

export const catalogProviders = (catalog: readonly HarnessCatalogEntry[]): ModelProvider[] => [
  ...new Set(
    catalog.flatMap((entry) =>
      entry.credentials.flatMap((credential) =>
        credential.provider !== "Unrecognised" && pasted(credential.kind) ? [credential.provider] : [],
      ),
    ),
  ),
];

export const catalogKinds = (catalog: readonly HarnessCatalogEntry[], provider: ModelProvider): CredentialKind[] => [
  ...new Set(
    catalog.flatMap((entry) =>
      entry.credentials
        .filter((credential) => credential.provider === provider)
        .map((credential) => credential.kind)
        .filter(pasted),
    ),
  ),
];

export const catalogVariable = (
  catalog: readonly HarnessCatalogEntry[],
  provider: ModelProvider,
  kind: CredentialKind,
): string => {
  const matching = catalog.flatMap((entry) =>
    entry.credentials.filter((credential) => credential.provider === provider && credential.kind === kind),
  );
  return (matching.find((credential) => credential.fixed.length === 0) ?? matching[0])?.variable ?? "";
};

const keptOf = (key: KnownSecretKey): SecretMemberUpdate => {
  if (key.kind === "Variable") return { kind: key.kind, name: key.name };
  if (key.kind === "ApiKey") return { kind: key.kind, name: key.name, provider: key.provider };
  return { kind: key.kind, name: key.name, provider: key.provider, expiresAt: key.expiresAt };
};

interface NamedSecret {
  name: string;
  provider?: string;
}

export const overlaps = (left: NamedSecret, right: NamedSecret): boolean =>
  left.name === right.name ||
  (left.provider !== undefined && left.provider !== "Unrecognised" && left.provider === right.provider);

export const replacedBy = (keys: readonly KnownSecretKey[], added: SecretValue): KnownSecretKey[] =>
  keys.filter((key) => overlaps(key, added));

export const withSecret = (keys: readonly KnownSecretKey[], added: SecretValue): SecretMemberUpdate[] => {
  const replaced = new Set(replacedBy(keys, added).map((key) => key.name));
  return [...keys.filter((key) => !replaced.has(key.name)).map(keptOf), added];
};
