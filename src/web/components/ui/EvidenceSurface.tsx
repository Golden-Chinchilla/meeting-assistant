import { useEffect, useRef, type ReactNode, type RefObject } from "react";
export function EvidenceSurface({
  wide,
  onClose,
  restoreFocusRef,
  children,
}: {
  wide: boolean;
  onClose: () => void;
  restoreFocusRef: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (wide) return;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      restoreFocusRef.current?.focus();
    };
  }, [wide, restoreFocusRef]);
  return wide ? (
    <aside
      id="evidence-panel"
      className="evidence-inspector"
      aria-labelledby="evidence-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      {children}
    </aside>
  ) : (
    <dialog
      ref={ref}
      id="evidence-panel"
      className="evidence-inspector"
      aria-labelledby="evidence-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
