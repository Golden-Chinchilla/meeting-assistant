import { t, useLanguage, setUiLanguage } from "../../i18n";
export function LanguageSwitch() {
  const language = useLanguage();
  return (
    <div className="ui-language-switch" role="group" aria-label={t("界面语言")}>
      <button
        type="button"
        aria-pressed={language === "zh"}
        onClick={() => setUiLanguage("zh")}
      >
        中文
      </button>
      <span aria-hidden="true">/</span>
      <button
        type="button"
        aria-pressed={language === "en"}
        onClick={() => setUiLanguage("en")}
      >
        EN
      </button>
    </div>
  );
}
