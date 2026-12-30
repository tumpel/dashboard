import { WifiOffIcon } from "lucide-react";
import { useLiveState } from "../context";

export const LiveNotice = () => {
  const { state, reconnect } = useLiveState();
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-2.5 z-40 flex justify-center max-md:group-has-data-[item=reading]/shell:justify-start max-md:group-has-data-[item=reading]/shell:pl-26"
    >
      {state !== "Live" && (
        <span className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-medium text-warning shadow-float">
          <WifiOffIcon className="size-3.5 shrink-0" aria-hidden />
          {state === "Reconnecting" ? "Reconnecting" : "Live updates stopped."}
          {state === "Stopped" && reconnect !== undefined && (
            <button type="button" onClick={reconnect} className="min-h-0! underline underline-offset-3">
              Reconnect
            </button>
          )}
        </span>
      )}
    </div>
  );
};
