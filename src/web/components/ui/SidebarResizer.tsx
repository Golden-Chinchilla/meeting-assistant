import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { t } from "../../i18n";

const MIN_WIDTH = 220;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 242;
const STORAGE_KEY = "ma-sidebar-width";

export function SidebarResizer({ container }: {
  container: RefObject<HTMLElement | null>;
}) {
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH) return saved;
    } catch { /* Storage preferences are optional. */ }
    return DEFAULT_WIDTH;
  });
  const [viewportWidth, setViewportWidth] = useState(window.innerWidth);
  const [resizing, setResizing] = useState(false);
  const handle = useRef<HTMLDivElement>(null);
  const latestWidth = useRef(width);
  const drag = useRef<{ x: number; width: number; original: number } | null>(null);
  const maxWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, viewportWidth - 520));
  const actualWidth = Math.min(width, maxWidth);
  const clamp = (value: number) => Math.round(Math.max(MIN_WIDTH, Math.min(maxWidth, value)));

  useLayoutEffect(() => {
    // A child's layout effect can precede attachment of the parent's ref.
    const root = container.current ?? handle.current?.parentElement;
    root?.style.setProperty("--preferred-sidebar-width", `${width}px`);
  }, [container, width]);
  useEffect(() => {
    const update = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    const root = container.current;
    if (root) root.toggleAttribute("data-sidebar-resizing", resizing);
    return () => { root?.removeAttribute("data-sidebar-resizing"); };
  }, [container, resizing]);
  useEffect(() => {
    const root = container.current;
    return () => { root?.style.removeProperty("--preferred-sidebar-width"); };
  }, [container]);

  function change(value: number, persist = false) {
    const next = clamp(value);
    latestWidth.current = next;
    setWidth(next);
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, String(next)); } catch { /* Keep the session preference. */ }
    }
  }
  function finish(cancel = false) {
    const start = drag.current;
    if (!start) return;
    drag.current = null;
    setResizing(false);
    if (cancel) {
      latestWidth.current = start.original;
      setWidth(start.original);
    } else change(latestWidth.current, true);
  }

  return (
    <div
      ref={handle}
      className="sidebar-resizer"
      role="separator"
      tabIndex={0}
      aria-label={t("调整会议列表宽度")}
      aria-orientation="vertical"
      aria-controls="meeting-sidebar"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={maxWidth}
      aria-valuenow={actualWidth}
      title={t("拖动调整宽度，双击恢复默认")}
      onDoubleClick={() => change(DEFAULT_WIDTH, true)}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: actualWidth, original: width };
        setResizing(true);
      }}
      onPointerMove={(event) => {
        if (drag.current) change(drag.current.width + event.clientX - drag.current.x);
      }}
      onPointerUp={() => finish()}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && drag.current) {
          event.preventDefault();
          finish(true);
          return;
        }
        const step = event.shiftKey ? 24 : 8;
        const next = event.key === "ArrowLeft" ? actualWidth - step
          : event.key === "ArrowRight" ? actualWidth + step
          : event.key === "Home" ? MIN_WIDTH
          : event.key === "End" ? maxWidth : null;
        if (next !== null) {
          event.preventDefault();
          change(next, true);
        }
      }}
    />
  );
}
