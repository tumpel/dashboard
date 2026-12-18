import { type ReactNode, useEffect, useRef } from "react";

export const WizardFrame = ({ crumb, title, children }: { crumb: ReactNode; title: string; children: ReactNode }) => {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <>
      <div className="mb-5">
        <div className="text-[13px] text-muted-foreground">{crumb}</div>
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight wrap-anywhere focus:outline-none"
        >
          {title}
        </h1>
      </div>
      <div className="grid max-w-2xl gap-4">
        <p className="text-sm text-muted-foreground">Step 1 of 1</p>
        {children}
      </div>
    </>
  );
};
