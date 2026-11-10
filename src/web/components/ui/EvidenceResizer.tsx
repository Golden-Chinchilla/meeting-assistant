import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../../i18n";

const MIN = 280, MAX = 560, DEFAULT = 330;
const storageKey = "ma-evidence-width";
export function EvidenceResizer() {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; original: number } | null>(null);
  const [preferred, setPreferred] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= MIN && saved <= MAX) return saved;
    } catch { /* Width is an optional preference. */ }
    return DEFAULT;
  });
  const [max, setMax] = useState(MAX);
  const width = Math.min(preferred, max);
  const latest = useRef(width);
  useLayoutEffect(() => {
    const root = handle.current?.closest<HTMLElement>(".meeting-document");
    if (!root) return;
    const measure = () => setMax(Math.max(MIN, Math.min(MAX, root.clientWidth - 360)));
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const root = handle.current?.closest<HTMLElement>(".meeting-document");
    root?.style.setProperty("--inspector-width", `${width}px`);
    return () => { root?.style.removeProperty("--inspector-width"); };
  }, [width]);
  function change(next: number, save = false) {
    latest.current = Math.round(Math.max(MIN, Math.min(max, next)));
    setPreferred(latest.current);
    if (save) {
      try { localStorage.setItem(storageKey, String(latest.current)); } catch { /* Keep current width. */ }
    }
  }
  function finish(cancel = false) {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    document.body.classList.remove("resizing-evidence");
    change(cancel ? start.original : latest.current, !cancel);
  }
  useLayoutEffect(() => () => { document.body.classList.remove("resizing-evidence"); }, []);
  return <div ref={handle} className="evidence-resizer" role="separator" tabIndex={0}
    aria-label={t("调整原话面板宽度")} aria-orientation="vertical"
    aria-controls="evidence-panel" aria-valuemin={MIN} aria-valuemax={max} aria-valuenow={width}
    title={t("拖动调整宽度，双击恢复默认")}
    onDoubleClick={() => change(DEFAULT, true)}
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault(); event.currentTarget.focus();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { x: event.clientX, width, original: preferred };
      latest.current = width;
      document.body.classList.add("resizing-evidence");
    }}
    onPointerMove={(event) => { if (drag.current) change(drag.current.width + drag.current.x - event.clientX); }}
    onPointerUp={() => finish()} onPointerCancel={() => finish(true)} onLostPointerCapture={() => finish()}
    onKeyDown={(event) => {
      if (event.key === "Escape") { finish(true); return; }
      const step = event.shiftKey ? 24 : 8;
      const next = event.key === "ArrowLeft" ? width + step : event.key === "ArrowRight" ? width - step
        : event.key === "Home" ? MIN : event.key === "End" ? max : null;
      if (next !== null) { event.preventDefault(); change(next, true); }
    }} />;
}
