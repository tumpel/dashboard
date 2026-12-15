import { useId } from "react";

export const LogoMark = ({ size }: { size: number }) => {
  const maskId = useId();
  return (
    <svg viewBox="0 0 110 110" width={size} height={size} aria-hidden>
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="110" height="110">
        <rect width="110" height="110" fill="#fff" />
        <path d="M35 0H77.5V60Q77.5 85 56.25 85Q35 85 35 60Z" />
        <rect x="40.75" y="11.25" width="13.5" height="22.5" fill="#fff" />
        <rect x="58.75" y="13.25" width="13.5" height="22.5" fill="#fff" />
      </mask>
      <rect
        x="10"
        y="10"
        width="90"
        height="90"
        rx="13.5"
        transform="rotate(5 55 55)"
        mask={`url("#${maskId}")`}
        fill="currentColor"
      />
    </svg>
  );
};

export const Logo = () => (
  <span className="flex items-center gap-2">
    <LogoMark size={28} />
    <span className="text-[17px] font-semibold tracking-tight">Tumpel</span>
  </span>
);
