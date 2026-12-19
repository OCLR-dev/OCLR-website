"use client";
import {
  ensureAppearanceStylesheet,
  activateAppearanceStylesheet,
} from "@/lib/appearance-styles";
import { appearanceLabel } from "@/i18n/appearance";
import { useLayoutEffect, useRef, useState } from "react";
import {
  appearanceCookie,
  publicAppearances,
  isPublicAppearance,
  type Appearance,
} from "@/lib/preferences";
import { useAppearanceScope } from "./appearance-provider";
import { useAppTranslations } from "@/i18n/shared";
// Preference menus share geometry and focus styling.
import styles from "./language-control.module.css";
import { usePreferenceMenu } from "./use-preference-menu";

export function AppearanceControl({
  initialAppearance,
  defaultAppearance = "default",
  initialPreference,
}: {
  initialAppearance: Appearance;
  defaultAppearance?: Appearance;
  initialPreference?: Appearance;
}) {
  const tr = useAppTranslations();
  const scope = useAppearanceScope();
  const [localAppearance, setAppearance] = useState(initialAppearance);
  const [localPreference, setPreference] = useState<Appearance | "site">(
    isPublicAppearance(initialPreference) ? initialPreference : "site",
  );
  const appearance = scope?.appearance ?? localAppearance;
  const preference = scope ? (scope.preference ?? "site") : localPreference;
  const inheritedDefault = scope?.inheritedDefault ?? defaultAppearance;
  const latestDefault = useRef(inheritedDefault);
  useLayoutEffect(() => {
    latestDefault.current = inheritedDefault;
  }, [inheritedDefault]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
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
    optionAttribute: "data-appearance-option",
    selected: preference,
    first: "site",
    last: publicAppearances[publicAppearances.length - 1],
  });
  const name = (value: Appearance | "site") =>
    value === "site"
      ? scope?.edition
        ? tr("Use tournament/site default")
        : tr("Use site default")
      : appearanceLabel(value, tr);
  return (
    <div
      className={`appearance-control ${styles.root}`}
      ref={root}
      onBlur={onRootBlur}
    >
      <button
        type="button"
        className="secondary appearance-trigger"
        ref={trigger}
        aria-label={tr("Website appearance")}
        title={`${tr("Website appearance")}: ${name(appearance)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.1-2.5H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3Z" />
          <circle cx="7.5" cy="10" r=".8" />
          <circle cx="11" cy="7" r=".8" />
          <circle cx="15.5" cy="8" r=".8" />
        </svg>
        <span className="mobile-preference-label" aria-hidden="true">
          {tr("Appearance")}
        </span>
        <span className="mobile-preference-value" aria-hidden="true">
          {name(appearance)}
        </span>
      </button>
      {loadError && <p role="alert">{tr("Please try again.")}</p>}
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={tr("Website appearance")}
          className={styles.menu}
          onKeyDown={onMenuKeyDown}
        >
          {(["site", ...publicAppearances] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === preference}
              tabIndex={-1}
              data-appearance-option={value}
              disabled={loading}
              onClick={async () => {
                let effective =
                  value === "site" ? latestDefault.current : value;
                const previous = document.cookie
                  .split("; ")
                  .find((entry) => entry.startsWith(`${appearanceCookie}=`))
                  ?.slice(appearanceCookie.length + 1);
                const requested = value === "site" ? undefined : value;
                const persist = (choice: string | undefined) => {
                  document.cookie = `${appearanceCookie}=${choice ?? ""}; Path=/; Max-Age=${choice ? 31536000 : 0}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
                };
                // Navigation/reload must retain the explicit choice even if
                // the CSS request is still in flight. Failed loads roll it back.
                persist(requested);
                setLoading(true);
                setLoadError(false);
                try {
                  // Inheritance follows the current route even when navigation
                  // finishes before the clicked route's stylesheet request.
                  for (;;) {
                    effective =
                      value === "site" ? latestDefault.current : value;
                    try {
                      await ensureAppearanceStylesheet(effective);
                    } catch (error) {
                      if (
                        value === "site" &&
                        effective !== latestDefault.current
                      )
                        continue;
                      throw error;
                    }
                    if (value !== "site" || effective === latestDefault.current)
                      break;
                  }
                } catch {
                  const current = document.cookie
                    .split("; ")
                    .find((entry) => entry.startsWith(`${appearanceCookie}=`))
                    ?.slice(appearanceCookie.length + 1);
                  if (current === requested)
                    persist(
                      isPublicAppearance(previous) ? previous : undefined,
                    );
                  setLoadError(true);
                  setLoading(false);
                  return;
                }
                scope?.choose(value === "site" ? undefined : value);
                activateAppearanceStylesheet(effective);
                setLoading(false);
                setPreference(value);
                setAppearance(effective);
                closeAndFocusTrigger();
              }}
            >
              <span className={styles.optionLabel}>
                <span
                  className={styles.appearanceSwatch}
                  data-appearance-swatch={
                    value === "site" ? inheritedDefault : value
                  }
                  aria-hidden="true"
                />
                <span>{name(value)}</span>
              </span>
              <span aria-hidden="true">{value === preference ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
