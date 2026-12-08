import { useEffect, useState, type RefObject } from "react";

/** A number that changes whenever the element is resized, so canvases know to redraw. */
export function useSize(ref: RefObject<HTMLElement | null>) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(() => setN((x) => x + 1));
    o.observe(el);
    return () => o.disconnect();
  }, [ref]);
  return n;
}
