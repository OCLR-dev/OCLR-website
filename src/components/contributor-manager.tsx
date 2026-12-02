"use client";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import { contributionDescriptionOptions } from "@/i18n/contributor-descriptions";
import type { Contributor } from "@/lib/contributor-model";
import type { UpdateContributorsInput } from "@/lib/staff-administration-write-contracts";
import type { ExplicitReadData } from "@/lib/explicit-read-contracts";
import { ReadOnlyFields } from "./staff-read-only";
import { Avatar } from "./avatar";
import { CountryFlag } from "./country-flag";
import Link from "./pending-link";
import styles from "./contributor-manager.module.css";

type Draft = Omit<Contributor, "osuId"> & { osuId: string };
type VisibilityFilter = "all" | "public" | "hidden";

function isValidOsuId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

export function ContributorManager({
  initial,
}: {
  initial: ExplicitReadData<"contributorsForAdmin">;
}) {
  const tr = useAppTranslations();
  const descriptionOptions = contributionDescriptionOptions(tr);
  const router = useRouter();
  const countries = new Map(
    initial.entries.map(({ osuId, countryCode }) => [osuId, countryCode]),
  );
  const editable = (directory: typeof initial) => ({
    revision: directory.revision,
    entries: directory.entries.map(
      ({ id, name, osuId, published, description }) => ({
        id,
        name,
        osuId,
        published,
        description,
      }),
    ),
  });
  const drafts = (entries: Contributor[]): Draft[] =>
    entries.map((entry) => ({ ...entry, osuId: String(entry.osuId) }));
  const [saved, setSaved] = useState(() => editable(initial));
  const [entries, setEntries] = useState(() => drafts(saved.entries));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState<VisibilityFilter>("all");

  const values = entries.map((entry) => ({
    ...entry,
    osuId: Number(entry.osuId),
  }));
  const changed = JSON.stringify(values) !== JSON.stringify(saved.entries);
  const savedDescriptions = new Map(
    saved.entries.map(({ id, description }) => [id, description]),
  );

  const duplicateOsuIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      if (isValidOsuId(entry.osuId)) {
        counts.set(entry.osuId, (counts.get(entry.osuId) ?? 0) + 1);
      }
    }
    return new Set(
      [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id),
    );
  }, [entries]);

  const stats = useMemo(() => {
    let published = 0;
    let hidden = 0;
    let withDescription = 0;
    for (const entry of entries) {
      if (entry.published) published++;
      else hidden++;
      if (entry.description) withDescription++;
    }
    return {
      total: entries.length,
      published,
      hidden,
      withDescription,
      duplicates: duplicateOsuIds.size,
    };
  }, [entries, duplicateOsuIds]);

  const isFiltered = query.trim().length > 0 || visibility !== "all";

  const indexedEntries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => {
        if (visibility === "public" && !entry.published) return false;
        if (visibility === "hidden" && entry.published) return false;
        if (needle) {
          const descLabel = entry.description
            ? (descriptionOptions.get(entry.description) ?? entry.description)
            : "";
          const haystack =
            `${entry.name} ${entry.osuId} ${descLabel}`.toLowerCase();
          if (!haystack.includes(needle)) return false;
        }
        return true;
      });
  }, [entries, query, visibility, descriptionOptions]);

  function descriptionChoices(id: string) {
    const savedDescription = savedDescriptions.get(id);
    return savedDescription && !descriptionOptions.has(savedDescription)
      ? ([[savedDescription, savedDescription], ...descriptionOptions] as const)
      : descriptionOptions;
  }

  function edit(id: string, patch: Partial<Draft>) {
    setEntries((rows) =>
      rows.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
    setFeedback("");
  }

  function move(index: number, direction: number) {
    setEntries((rows) => {
      const next = [...rows];
      [next[index], next[index + direction]] = [
        next[index + direction],
        next[index],
      ];
      return next;
    });
    setFeedback("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/admin/contributors", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: values,
          expectedRevision: saved.revision,
        } satisfies UpdateContributorsInput),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(tr(body.error));
        return;
      }
      const directory = editable(body as typeof initial);
      setSaved(directory);
      setEntries(drafts(directory.entries));
      setFeedback(tr("Contributors saved."));
      router.refresh();
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ReadOnlyFields>
      <form
        className={`form-stack contributor-manager ${styles.manager}`}
        onSubmit={save}
        aria-busy={busy}
      >
        <div className={styles.introBar}>
          <p className={`muted contributor-intro ${styles.introText}`}>
            {tr(
              "Changes take effect only when you save. Public entries appear on About. Contributor entries do not grant staff access.",
            )}
          </p>
          <Link className={styles.aboutLink} href="/about#contributors">
            {tr("View About page")} ↗
          </Link>
        </div>

        {/* 1. KPI Summary Strip */}
        <section
          className={styles.kpiGrid}
          aria-label={tr("Contributor directory summary")}
        >
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>{tr("Total entries")}</span>
            <div className={styles.kpiValue}>{stats.total} / 100</div>
            <span className={styles.kpiSub}>
              {tr("{value0} with description", {
                value0: stats.withDescription,
              })}
            </span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>
              {stats.published > 0 && (
                <span className={styles.kpiDot} aria-hidden="true" />
              )}
              <span>{tr("Shown on About")}</span>
            </span>
            <div className={styles.kpiValue}>{stats.published}</div>
            <span className={styles.kpiSub}>{tr("Public credits list")}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>{tr("Hidden entries")}</span>
            <div className={styles.kpiValue}>{stats.hidden}</div>
            <span className={styles.kpiSub}>{tr("Admin directory only")}</span>
          </div>
          <div
            className={styles.kpiCard}
            data-tone={stats.duplicates > 0 || changed ? "warning" : undefined}
          >
            <span className={styles.kpiLabel}>
              {(stats.duplicates > 0 || changed) && (
                <span
                  className={styles.kpiDot}
                  data-tone="warning"
                  aria-hidden="true"
                />
              )}
              <span>{tr("Directory revision")}</span>
            </span>
            <div className={styles.kpiValue}>#{saved.revision}</div>
            <span className={styles.kpiSub}>
              {stats.duplicates > 0
                ? tr("{value0} duplicate osu! IDs", {
                    value0: stats.duplicates,
                  })
                : changed
                  ? tr("Pending save")
                  : tr("Up to date")}
            </span>
          </div>
        </section>

        {/* 2. Search & Visibility Filter Bar */}
        {entries.length > 0 && (
          <div className={styles.filterBar}>
            <div className={styles.filterSearch}>
              <input
                type="search"
                aria-label={tr("Search contributors")}
                placeholder={tr("Search by display name, osu! ID or role…")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div
              className={styles.filterTabs}
              role="group"
              aria-label={tr("Filter contributor visibility")}
            >
              {(
                [
                  ["all", tr("All"), stats.total],
                  ["public", tr("Public"), stats.published],
                  ["hidden", tr("Unpublished"), stats.hidden],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  className={
                    visibility === key
                      ? styles.filterBtn
                      : `secondary ${styles.filterBtn}`
                  }
                  aria-pressed={visibility === key}
                  onClick={() => setVisibility(key)}
                >
                  <span>{label}</span>
                  <span>({count})</span>
                </button>
              ))}
              {isFiltered && (
                <button
                  type="button"
                  className={`secondary ${styles.filterBtn}`}
                  onClick={() => {
                    setQuery("");
                    setVisibility("all");
                  }}
                >
                  {tr("Clear filters")}
                </button>
              )}
            </div>
          </div>
        )}

        {isFiltered && entries.length > 0 && (
          <p className={styles.filterNotice}>
            {tr(
              "Showing {shown} of {total}. Clear filters to reorder entries.",
              {
                shown: indexedEntries.length,
                total: entries.length,
              },
            )}
          </p>
        )}

        {/* 3. Editable Contributor Cards & Sticky Save Toolbar */}
        <fieldset
          className={`contributor-list ${styles.listFieldset}`}
          disabled={busy}
        >
          <legend className="sr-only">{tr("Contributors")}</legend>
          {entries.length === 0 ? (
            <div className={styles.emptyPanel}>
              <p className="muted">{tr("No contributors")}</p>
            </div>
          ) : indexedEntries.length === 0 ? (
            <div className={styles.emptyPanel}>
              <p className="muted">{tr("No matching contributors.")}</p>
            </div>
          ) : (
            indexedEntries.map(({ entry, index }) => {
              const validId = isValidOsuId(entry.osuId);
              const numericId = validId ? Number(entry.osuId) : null;
              const isDuplicate = validId && duplicateOsuIds.has(entry.osuId);
              return (
                <fieldset
                  className={`settings-card contributor-row ${styles.rowCard}`}
                  data-published={entry.published || undefined}
                  data-duplicate={isDuplicate || undefined}
                  key={entry.id}
                >
                  <legend className="sr-only">
                    {tr("Contributor {number}", { number: index + 1 })}
                  </legend>

                  <div className={styles.rowHeader}>
                    <div className={styles.rowIdentity}>
                      <span className={styles.rankBadge}>#{index + 1}</span>
                      <div className={`contributor-avatar ${styles.avatarBox}`}>
                        {numericId !== null ? (
                          <>
                            <span aria-hidden="true">
                              <Avatar osuId={numericId} username={entry.name} />
                            </span>
                            <CountryFlag
                              code={countries.get(numericId)}
                              size="small"
                            />
                          </>
                        ) : (
                          <span
                            className={styles.avatarPlaceholder}
                            aria-hidden="true"
                          >
                            ?
                          </span>
                        )}
                      </div>
                      <div className={styles.identityMeta}>
                        <span
                          className={
                            entry.name.trim()
                              ? styles.identityName
                              : `${styles.identityName} ${styles.identityPlaceholder}`
                          }
                        >
                          {entry.name.trim() || tr("Untitled contributor")}
                        </span>
                        {numericId !== null && (
                          <a
                            className={styles.osuProfileLink}
                            href={`https://osu.ppy.sh/users/${numericId}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {tr("osu! ID ")}
                            {numericId} ↗
                          </a>
                        )}
                      </div>
                    </div>
                    <div className={styles.rowPills}>
                      {isDuplicate && (
                        <span className={styles.statusPill} data-tone="danger">
                          {tr("Duplicate osu! ID")}
                        </span>
                      )}
                      <span
                        className={styles.statusPill}
                        data-tone={entry.published ? "accent" : "muted"}
                      >
                        {entry.published ? tr("Public") : tr("Unpublished")}
                      </span>
                    </div>
                  </div>

                  <div className={`contributor-fields ${styles.fieldsGrid}`}>
                    <label className="field">
                      <span>{tr("Display name")}</span>
                      <input
                        required
                        maxLength={80}
                        value={entry.name}
                        onChange={(event) =>
                          edit(entry.id, { name: event.target.value })
                        }
                      />
                    </label>
                    <label className="field">
                      <span>{tr("osu! user ID")}</span>
                      <input
                        required
                        inputMode="numeric"
                        pattern="[1-9][0-9]*"
                        maxLength={16}
                        value={entry.osuId}
                        onChange={(event) =>
                          edit(entry.id, { osuId: event.target.value })
                        }
                      />
                    </label>
                    <label
                      className={`field contributor-description-field ${styles.descriptionField}`}
                    >
                      <span>{tr("Contribution description")}</span>
                      <select
                        value={entry.description ?? ""}
                        onChange={(event) =>
                          edit(entry.id, {
                            description: event.target.value || undefined,
                          })
                        }
                      >
                        <option value="">{tr("None")}</option>
                        {Array.from(
                          descriptionChoices(entry.id),
                          ([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  </div>

                  <div className={`contributor-row-footer ${styles.rowFooter}`}>
                    <label
                      className={`contributor-public ${styles.publicToggle}`}
                      data-checked={entry.published || undefined}
                    >
                      <input
                        type="checkbox"
                        checked={entry.published}
                        onChange={(event) =>
                          edit(entry.id, { published: event.target.checked })
                        }
                      />
                      <span>{tr("Show on About")}</span>
                    </label>
                    <div
                      className={`actions contributor-row-actions ${styles.rowActions}`}
                    >
                      <button
                        className={`secondary contributor-move ${styles.moveBtn}`}
                        type="button"
                        disabled={index === 0 || isFiltered}
                        aria-label={tr("Move contributor {number} up", {
                          number: index + 1,
                        })}
                        title={
                          isFiltered
                            ? tr("Clear filters to reorder")
                            : tr("Move up")
                        }
                        onClick={() => move(index, -1)}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="20"
                          height="20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path d="m6 12 6-6 6 6M12 6v12" />
                        </svg>
                      </button>
                      <button
                        className={`secondary contributor-move ${styles.moveBtn}`}
                        type="button"
                        disabled={index === entries.length - 1 || isFiltered}
                        aria-label={tr("Move contributor {number} down", {
                          number: index + 1,
                        })}
                        title={
                          isFiltered
                            ? tr("Clear filters to reorder")
                            : tr("Move down")
                        }
                        onClick={() => move(index, 1)}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          width="20"
                          height="20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path d="m6 12 6 6 6-6M12 6v12" />
                        </svg>
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => {
                          setEntries((rows) =>
                            rows.filter((row) => row.id !== entry.id),
                          );
                          setFeedback("");
                        }}
                      >
                        {tr("Remove")}
                      </button>
                    </div>
                  </div>
                </fieldset>
              );
            })
          )}

          <div
            className={`actions contributor-toolbar ${styles.toolbar}`}
            data-dirty={changed || undefined}
          >
            <div className={styles.toolbarGroup}>
              <button
                type="button"
                className="secondary"
                disabled={entries.length >= 100}
                onClick={() => {
                  setQuery("");
                  setVisibility("all");
                  setEntries((rows) => [
                    ...rows,
                    {
                      id: crypto.randomUUID(),
                      name: "",
                      osuId: "",
                      published: false,
                    },
                  ]);
                  setFeedback("");
                }}
              >
                {tr("Add contributor")}
              </button>
              {changed && !busy && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEntries(drafts(saved.entries));
                    setError("");
                    setFeedback("");
                  }}
                >
                  {tr("Discard changes")}
                </button>
              )}
            </div>
            <div className={styles.toolbarGroup}>
              {changed && !busy && (
                <span className={`muted ${styles.unsavedStatus}`} role="status">
                  {tr("Unsaved changes")}
                </span>
              )}
              <button type="submit" disabled={!changed || busy}>
                {busy ? tr("Saving…") : tr("Save contributors")}
              </button>
            </div>
          </div>
        </fieldset>

        {feedback && (
          <p className="notice" role="status">
            {feedback}
          </p>
        )}
        {error && (
          <div className={`notice error-text ${styles.errorBox}`} role="alert">
            <p>{error}</p>
            <button
              className="secondary"
              type="button"
              onClick={() => window.location.reload()}
            >
              {tr("Refresh")}
            </button>
          </div>
        )}
      </form>
    </ReadOnlyFields>
  );
}
