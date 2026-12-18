import { type ReactNode, useEffect, useRef } from "react";

export const WizardFrame = ({
  crumb,
  title,
  step,
  total,
  children,
}: {
  crumb: ReactNode;
  title: string;
  step: number;
  total: number;
  children: ReactNode;
}) => {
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
        <p className="text-sm text-muted-foreground">
          Step {step} of {total}
        </p>
        {children}
      </div>
    </>
  );
};
