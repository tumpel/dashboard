import { MARK_GLYPH_PATH, MARK_SQUARE, MARK_STEMS, MARK_U, MARK_VIEW_BOX } from "@tumpel/pages";
import { useId } from "react";

export const LogoMark = ({ size }: { size: number }) => {
  const maskId = useId();
  return (
    <svg viewBox={MARK_VIEW_BOX} width={size} height={size} aria-hidden>
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="110" height="110">
        <rect width="110" height="110" fill="#fff" />
        <path d={MARK_U} />
        {MARK_STEMS.map((stem) => (
          <rect key={`${stem.x}:${stem.y}`} {...stem} fill="#fff" />
        ))}
      </mask>
      <rect {...MARK_SQUARE} mask={`url("#${maskId}")`} fill="currentColor" />
    </svg>
  );
};

export const FaviconMark = ({ size }: { size: number }) => (
  <svg viewBox={MARK_VIEW_BOX} width={size} height={size} role="img" aria-label="Tumpel">
    <path d={MARK_GLYPH_PATH} fill="#fff" fillRule="evenodd" />
  </svg>
);

export const Logo = () => (
  <span className="flex items-center gap-2">
    <LogoMark size={28} />
    <span className="text-[17px] font-semibold tracking-tight">Tumpel</span>
  </span>
);
