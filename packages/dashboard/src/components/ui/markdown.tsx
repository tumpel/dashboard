import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { cn } from "../../lib";

const PLUGINS = [remarkGfm, remarkBreaks];
const INSET = "bg-[color-mix(in_srgb,currentColor_7%,transparent)]";

function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline decoration-[color-mix(in_srgb,currentColor_45%,transparent)] underline-offset-3 hover:decoration-current max-sm:inline! max-sm:min-h-0"
    >
      {children}
    </a>
  );
}

const COMPONENTS: Components = {
  h1: ({ children }) => <h3 className="mt-2 text-body font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-2 text-body font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-1 font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h5 className="font-semibold">{children}</h5>,
  h5: ({ children }) => <h6 className="font-semibold">{children}</h6>,
  h6: ({ children }) => <h6 className="font-semibold">{children}</h6>,
  a: MarkdownLink,
  img: ({ src, alt }) => <MarkdownLink href={typeof src === "string" ? src : undefined}>{alt || "Image"}</MarkdownLink>,
  ul: ({ children }) => (
    <ul className="grid list-disc gap-1 pl-5 marker:text-[color-mix(in_srgb,currentColor_60%,transparent)]">
      {children}
    </ul>
  ),
  ol: ({ children, start }) => (
    <ol
      start={start}
      className="grid list-decimal gap-1 pl-5 marker:text-[color-mix(in_srgb,currentColor_60%,transparent)]"
    >
      {children}
    </ol>
  ),
  blockquote: ({ children }) => <blockquote className="grid gap-2 pl-4 opacity-80">{children}</blockquote>,
  hr: () => <div className="h-1" />,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  code: ({ children }) => (
    <code className={cn("rounded-md px-1 py-0.5 font-mono text-[0.86em] in-[pre]:bg-transparent in-[pre]:p-0", INSET)}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className={cn("overflow-x-auto rounded-md px-3 py-2.5 font-mono text-[0.93em] leading-relaxed", INSET)}>
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className={cn("w-fit max-w-full overflow-x-auto rounded-md px-1 py-1.5", INSET)}>
      <table className="text-[0.93em] tabular-nums">{children}</table>
    </div>
  ),
  th: ({ children, style }) => (
    <th style={style} className="px-2.5 py-1 text-left font-medium whitespace-nowrap opacity-75">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="min-w-20 px-2.5 py-1 align-top wrap-normal">
      {children}
    </td>
  ),
};

function Markdown({ children }: { children: string }) {
  return (
    <div data-slot="markdown" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}

export { Markdown };
