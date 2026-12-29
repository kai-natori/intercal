import type { Locale } from "@/i18n/messages";

export const LOCALE_STORAGE_KEY = "intercal-locale";

export function isLocale(value: string | null): value is Locale {
  return value === "en" || value === "ja" || value === "zh-CN";
}

export function detectBrowserLocale(): Locale {
  const language = navigator.language.toLowerCase();
  if (language.startsWith("ja")) return "ja";
  if (language.startsWith("zh")) return "zh-CN";
  return "en";
}

export function readStoredLocale(): Locale | null {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function resolveInitialLocale(): Locale {
  return readStoredLocale() ?? detectBrowserLocale();
}

export function persistLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage failures; the in-memory choice still applies for this visit.
  }
}

export function applyDocumentLocale(locale: Locale) {
  document.documentElement.lang = locale;
}
