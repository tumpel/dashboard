import { z } from "zod";

const StoredSignInSchema = z.object({
  tenantId: z.string(),
  tenantName: z.string(),
  email: z.string(),
  refreshToken: z.string(),
  signedInAt: z.number().default(0),
});

const StoredSignInsSchema = z.record(z.string(), StoredSignInSchema);

export type StoredSignIn = z.infer<typeof StoredSignInSchema>;

const KEY = "tumpel.signins";
const changes = new EventTarget();

export const onSignInsChanged = (listener: () => void): (() => void) => {
  const tab = window;
  const onStorage = ({ key }: StorageEvent): void => {
    if (key === KEY || key === null) listener();
  };
  tab.addEventListener("storage", onStorage);
  changes.addEventListener("change", listener);
  return () => {
    tab.removeEventListener("storage", onStorage);
    changes.removeEventListener("change", listener);
  };
};

export const storageOf = (kind: "localStorage" | "sessionStorage"): Storage | null => {
  try {
    return window[kind];
  } catch {
    return null;
  }
};

export const readSignIns = (): Record<string, StoredSignIn> => {
  const parsed = StoredSignInsSchema.safeParse(JSON.parse(storageOf("localStorage")?.getItem(KEY) ?? "{}"));
  return parsed.success ? parsed.data : {};
};

export const writeSignIn = (signIn: StoredSignIn): void => {
  storageOf("localStorage")?.setItem(KEY, JSON.stringify({ ...readSignIns(), [signIn.tenantId]: signIn }));
  changes.dispatchEvent(new Event("change"));
};

export const forgetSignIn = (tenantId: string): void => {
  const { [tenantId]: _forgotten, ...rest } = readSignIns();
  storageOf("localStorage")?.setItem(KEY, JSON.stringify(rest));
  changes.dispatchEvent(new Event("change"));
};

export const forgetAllSignIns = (): void => {
  storageOf("localStorage")?.removeItem(KEY);
  changes.dispatchEvent(new Event("change"));
};
