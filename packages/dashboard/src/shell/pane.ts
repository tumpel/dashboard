export const STEP = 16;

export const storedWidth = (name: string): number | undefined => {
  const width = Number(localStorage.getItem(`fabric-${name}-width`));
  return width > 0 ? width : undefined;
};

export const storedCollapsed = (name: string): boolean => localStorage.getItem(`fabric-${name}`) === "collapsed";

export const storeCollapsed = (name: string, collapsed: boolean) =>
  localStorage.setItem(`fabric-${name}`, collapsed ? "collapsed" : "open");

type Resize = {
  name: string;
  edge: "start" | "end";
  min: number;
  max: () => number;
  width: () => number;
  apply: (width: number) => void;
};
export function resizable(handle: HTMLElement, { name, edge, min, max, width, apply }: Resize): () => void {
  const sign = edge === "end" ? 1 : -1;
  const clamp = (w: number) => Math.round(Math.min(Math.max(w, min), Math.max(min, max())));
  const announce = (w: number) => {
    handle.setAttribute("aria-valuemax", String(clamp(Infinity)));
    handle.setAttribute("aria-valuenow", String(w));
  };
  const set = (w: number) => {
    apply(w);
    announce(w);
  };
  const save = () => localStorage.setItem(`fabric-${name}-width`, String(clamp(width())));

  handle.setAttribute("aria-valuemin", String(min));
  const measure = () => announce(Math.round(width()));
  measure();

  let release = (): void => undefined;
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || "resizing" in document.documentElement.dataset) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width();
    handle.setPointerCapture(event.pointerId);
    document.documentElement.dataset.resizing = "";
    const move = (e: PointerEvent) => {
      if (e.pointerId === event.pointerId) set(clamp(startWidth + sign * (e.clientX - startX)));
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      release();
      save();
    };
    release = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", end);
      delete document.documentElement.dataset.resizing;
      release = () => undefined;
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", end);
  };
  const key = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -STEP, ArrowRight: STEP }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    set(clamp(width() + sign * step));
    save();
  };
  handle.addEventListener("pointerdown", down);
  handle.addEventListener("keydown", key);
  handle.addEventListener("focus", measure);
  return () => {
    release();
    handle.removeEventListener("pointerdown", down);
    handle.removeEventListener("keydown", key);
    handle.removeEventListener("focus", measure);
  };
}
