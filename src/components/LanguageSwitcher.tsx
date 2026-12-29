import { LOCALES } from "@/i18n/messages";
import { useI18n } from "@/i18n/I18nProvider";

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();

  return (
    <div className="flex items-center gap-1" role="group" aria-label={t("language")}>
      {LOCALES.map((item, index) => (
        <span key={item.id} className="flex items-center gap-1">
          {index > 0 ? <span className="text-border">/</span> : null}
          <button
            type="button"
            className={`text-xs sm:text-sm ${
              locale === item.id ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
            aria-pressed={locale === item.id}
            onClick={() => setLocale(item.id)}
          >
            {item.label}
          </button>
        </span>
      ))}
    </div>
  );
}
