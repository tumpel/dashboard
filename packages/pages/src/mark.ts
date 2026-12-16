export const MARK_VIEW_BOX = "0 0 110 110";

export const MARK_U = "M35 0H77.5V60Q77.5 85 56.25 85Q35 85 35 60Z";

export const MARK_STEMS = [
  { x: 40.75, y: 11.25, width: 13.5, height: 22.5 },
  { x: 58.75, y: 13.25, width: 13.5, height: 22.5 },
] as const;

export const MARK_SQUARE = { x: 10, y: 10, width: 90, height: 90, rx: 13.5, transform: "rotate(5 55 55)" } as const;

const SQUARE_ATTRS = `x="${MARK_SQUARE.x}" y="${MARK_SQUARE.y}" width="${MARK_SQUARE.width}" height="${MARK_SQUARE.height}" rx="${MARK_SQUARE.rx}" transform="${MARK_SQUARE.transform}"`;

export const markMaskSvg = (id: string): string =>
  `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="110" height="110"><rect width="110" height="110" fill="#fff"/><path d="${MARK_U}"/>${MARK_STEMS.map((stem) => `<rect x="${stem.x}" y="${stem.y}" width="${stem.width}" height="${stem.height}" fill="#fff"/>`).join("")}</mask>`;

export const markSvg = (id: string, ink: string, size: number): string =>
  `<svg viewBox="${MARK_VIEW_BOX}" width="${size}" height="${size}" aria-hidden="true">${markMaskSvg(id)}<rect ${SQUARE_ATTRS} mask="url(#${id})" fill="${ink}"/></svg>`;

const MARK_STEM_PATHS = MARK_STEMS.map(
  (stem) => `M${stem.x} ${stem.y}h${stem.width}v${stem.height}h${-stem.width}Z`,
).join(" ");

export const MARK_GLYPH_PATH = `${MARK_U} ${MARK_STEM_PATHS}`;

export const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEW_BOX}">
  <title>Tumpel</title>
  <path d="${MARK_GLYPH_PATH}" fill="#fff" fill-rule="evenodd"/>
</svg>
`;
