"use client";
import { LoadingOverlay } from "./loading-overlay";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { localeCookie, locales, type Locale } from "@/i18n/config";
import { useAppTranslations } from "@/i18n/shared";
import styles from "./language-control.module.css";
import { usePreferenceMenu } from "./use-preference-menu";

const names = { en: "English", "zh-Hans": "简体中文", "zh-Hant": "繁體中文" };
const shortNames = { en: "EN", "zh-Hans": "简", "zh-Hant": "繁" };
export function LanguageControl() {
  const locale = useLocale() as Locale;
  const tr = useAppTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const {
    open,
    id,
    root,
    trigger,
    onRootBlur,
    onTriggerClick,
    onTriggerKeyDown,
    onMenuKeyDown,
    closeAndFocusTrigger,
  } = usePreferenceMenu({
    optionAttribute: "data-locale",
    selected: locale,
    first: locales[0],
    last: locales[locales.length - 1],
  });
  return (
    <div
      className={`language-control ${styles.root}`}
      ref={root}
      onBlur={onRootBlur}
    >
      {pending && <LoadingOverlay />}
      <button
        type="button"
        className={`secondary ${styles.trigger}`}
        ref={trigger}
        disabled={pending}
        aria-busy={pending}
        aria-label={`${tr("Language")}: ${shortNames[locale]} / ${names[locale]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
      >
        <svg
          className="mobile-preference-icon"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
        <span className="mobile-preference-label" aria-hidden="true">
          {tr("Language")}
        </span>
        <span lang={locale} className={`${styles.fullName} language-full-name`}>
          {names[locale]}
        </span>
        <span
          lang={locale}
          className={`${styles.shortName} language-short-name`}
          aria-hidden="true"
        >
          {shortNames[locale]}
        </span>
        <svg
          className="language-chevron"
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div
          className={styles.menu}
          id={id}
          role="menu"
          aria-label={tr("Language")}
          onKeyDown={onMenuKeyDown}
        >
          {locales.map((value) => (
            <button
              type="button"
              key={value}
              role="menuitemradio"
              aria-checked={value === locale}
              tabIndex={-1}
              data-locale={value}
              lang={value}
              disabled={pending}
              onClick={() => {
                if (pending) return;
                closeAndFocusTrigger();
                // Clicking the detected language still makes it a manual preference.
                document.cookie = `${localeCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
                if (value === locale) return;
                start(() => router.refresh());
              }}
            >
              <span>{names[value]}</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                style={{ visibility: value === locale ? "visible" : "hidden" }}
              >
                <path d="m3 8 3 3 7-7" />
              </svg>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
