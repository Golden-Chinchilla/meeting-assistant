import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { Icon } from "./Icon";
export function BackToTop() {
  const [visible, setVisible] = useState(() => window.scrollY > 500);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > 500);
    window.addEventListener("scroll", update, { passive: true });
    update();
    return () => window.removeEventListener("scroll", update);
  }, []);
  if (!visible) return null;
  return <button className="back-to-top" aria-label={t("回到顶部")} title={t("回到顶部")}
    onClick={() => {
      const title = document.querySelector<HTMLElement>(".document-title-row h1");
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
      window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }}><Icon name="up" size={18} /><span>{t("顶部")}</span></button>;
}
