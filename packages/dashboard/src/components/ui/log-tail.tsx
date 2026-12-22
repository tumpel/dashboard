import { ExternalLinkIcon } from "lucide-react";
import { Button } from "./button";

function LogTail({ lines, label, fullLogUrl }: { lines: string[]; label: string; fullLogUrl?: string }) {
  return (
    <figure className="grid gap-2">
      <figcaption className="sr-only">{label}</figcaption>
      <pre className="max-h-72 overflow-y-auto rounded-md bg-muted/60 p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
        {lines.join("\n")}
      </pre>
      {fullLogUrl && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          render={<a href={fullLogUrl} target="_blank" rel="noreferrer" />}
        >
          Full log <ExternalLinkIcon aria-hidden />
        </Button>
      )}
    </figure>
  );
}

export { LogTail };
