import type { Prebuild } from "./api/port.ts";

const BUILD_POLL_MS = 5_000;
const FINISHED_BUILD_STATES: ReadonlySet<Prebuild["status"]["state"]> = new Set(["Done", "Failed"]);

export const buildPoll = (
  readStatus: "pending" | "error" | "success",
  build: Pick<Prebuild, "status"> | null | undefined,
): number | false => {
  if (readStatus === "error" || build === null || build === undefined) return false;
  return FINISHED_BUILD_STATES.has(build.status.state) ? false : BUILD_POLL_MS;
};
