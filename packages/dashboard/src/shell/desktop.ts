import { useSyncExternalStore } from "react";

const DESKTOP = "(min-width: 48rem)";
const subscribeDesktop = (notify: () => void) => {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

export const useDesktop = (): boolean =>
  useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches);
