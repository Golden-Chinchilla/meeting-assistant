import { useSyncExternalStore } from "react";
import { english } from "./translations";
export type UiLanguage = "zh" | "en";
const storageKey = "meeting-assistant-ui-language";
function initial(): UiLanguage {
  try {
    return localStorage.getItem(storageKey) === "en" ? "en" : "zh";
  } catch {
    return "zh";
  }
}
let language = initial();
const listeners = new Set<() => void>();
export const uiLanguage = () => language;
export const uiLocale = () => (language === "en" ? "en-US" : "zh-CN");
function apply() {
  document.documentElement.lang = language === "en" ? "en" : "zh-CN";
  document.title = language === "en" ? "Meeting Assistant · Workspace" : "Meeting Assistant · 会议空间";
}
apply();
export function setUiLanguage(value: UiLanguage) {
  language = value;
  apply();
  try {
    localStorage.setItem(storageKey, value);
  } catch {
    /* In-memory switching still works. */
  }
  for (const notify of listeners) notify();
}
window.addEventListener("storage", (event) => {
  if (event.key === storageKey)
    setUiLanguage(event.newValue === "en" ? "en" : "zh");
});
export function useLanguage() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  }, uiLanguage);
}
const reverse = new Map(Object.entries(english).map(([zh, en]) => [en, zh]));
export function t(key: string, values: Record<string, string | number> = {}) {
  const text =
    language === "en" ? (english[key] ?? key) : (reverse.get(key) ?? key);
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    String(values[name] ?? match),
  );
}
