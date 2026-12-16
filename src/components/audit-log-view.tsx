import controls from "./compact-controls.module.css";
import Link from "next/link";
import { AuditModuleTabs } from "@/components/audit-module-tabs";
import { auditChanges, auditModules } from "@/lib/audit";
import type { ExplicitReadData } from "@/lib/explicit-read-contracts";
import type { appTranslator } from "@/i18n/translate";
import styles from "./audit-log.module.css";

type Translator = ReturnType<typeof appTranslator>;

type AuditData = ExplicitReadData<"auditLog">;
type EditionOption = { slug: string; name: string };

export function auditActionTone(
  action: string,
): "create" | "update" | "warn" | "danger" {
  if (
    /revoke|delete|remove|reject|withdraw|ban|force_delete|restore_backup/i.test(
      action,
    )
  ) {
    return "danger";
  }
  if (/publish|approve|accept|create|open|release|complete/i.test(action)) {
    return "create";
  }
  if (
    /appoint|defer|lock|unlock|reset|refresh|override|transfer/i.test(action)
  ) {
    return "warn";
  }
  return "update";
}

function moduleDisplayLabel(module: string, tr: Translator) {
  switch (module) {
    case "site":
      return tr("Site settings");
    case "tournament":
      return tr("Tournament");
    case "registrations":
      return tr("Registrations");
    case "captains":
      return tr("Captains");
    case "teams":
      return tr("Teams");
    case "draft":
      return tr("draft_module");
    case "mappools":
      return tr("Mappools");
    case "staff":
      return tr("Staff");
    case "fixtures":
      return tr("Fixtures");
    case "results":
      return tr("Results");
    case "developer_api":
      return tr("Developer API access");
    default:
      return tr("All activity");
  }
}

export function AuditErrorView({
  message,
  tr,
}: {
  message: string;
  tr: Translator;
}) {
  return (
    <div className={`audit-workspace ${styles.auditPage}`}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className="eyebrow">{tr("ADMINISTRATION")}</p>
          <h1>{tr("Audit log")}</h1>
        </div>
      </header>
      <div role="alert" className={styles.errorBanner}>
        <p>{message}</p>
        <Link className="button secondary" href="/admin/audit">
          {tr("Reset audit filters")}
        </Link>
      </div>
    </div>
  );
}

export function AuditLogView({
  data,
  editions,
  tr,
}: {
  data: AuditData;
  editions: EditionOption[];
  tr: Translator;
}) {
  const f = data.filters;
  const query = new URLSearchParams(
    Object.entries(f)
      .filter(([key, value]) => key !== "page" && value !== "")
      .map(([key, value]) => [key, String(value)]),
  );
  const editionNames = new Map(editions.map((e) => [e.slug, e.name]));
  const advFilterCount = [f.actor, f.action, f.from, f.to].filter(
    Boolean,
  ).length;
  const moreFilters = advFilterCount > 0;
  const totalFilterCount = (f.edition ? 1 : 0) + advFilterCount;

  const activeModuleLabel = moduleDisplayLabel(f.module, tr);
  const activeEditionLabel = f.edition
    ? (editionNames.get(f.edition) ?? f.edition)
    : tr("All authorized tournaments");

  const pageSize = 25;
  const rangeStart = data.total === 0 ? 0 : (f.page - 1) * pageSize + 1;
  const rangeEnd = Math.min(data.total, rangeStart + data.rows.length - 1);
  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));

  const activeChips: string[] = [];
  if (f.edition) {
    activeChips.push(tr("Tournament: {name}", { name: activeEditionLabel }));
  }
  if (f.actor) {
    activeChips.push(tr("Actor ID: {id}", { id: f.actor }));
  }
  if (f.action) {
    activeChips.push(tr("Action: {action}", { action: f.action }));
  }
  if (f.from || f.to) {
    activeChips.push(
      tr("UTC dates: {from} → {to}", {
        from: f.from || "…",
        to: f.to || "…",
      }),
    );
  }

  return (
    <div className={`audit-workspace ${styles.auditPage}`}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className="eyebrow">{tr("ADMINISTRATION")}</p>
          <h1>{tr("Audit log")}</h1>
          <p className={styles.heroDesc}>
            {tr(
              "Track historical changes across site settings, permissions, registrations, mappools, and match results.",
            )}
          </p>
        </div>
        <span className={styles.utcPill}>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          {tr("All times are UTC.")}
        </span>
      </header>

      <div className={styles.summaryStrip}>
        <div className={styles.summaryTile}>
          <span className={styles.summaryLabel}>{tr("Matching events")}</span>
          <div className={styles.summaryValue}>
            <span>
              {tr("{count, plural, one {# event} other {# events}}", {
                count: data.total,
              })}
            </span>
            {data.rows.length > 0 && (
              <span className={styles.summarySub}>
                {tr("Showing {start}–{end}", {
                  start: rangeStart,
                  end: rangeEnd,
                })}
              </span>
            )}
          </div>
        </div>

        <div className={styles.summaryTile}>
          <span className={styles.summaryLabel}>{tr("Active scope")}</span>
          <div className={styles.summaryValue}>
            <span className={styles.summaryValueText}>
              {activeModuleLabel}
              {" · "}
              {activeEditionLabel}
            </span>
          </div>
        </div>

        <div className={styles.summaryTile}>
          <span className={styles.summaryLabel}>{tr("Filter status")}</span>
          <div className={styles.summaryValue}>
            <span>
              {totalFilterCount > 0
                ? tr(
                    "{count, plural, one {# filter active} other {# filters active}}",
                    {
                      count: totalFilterCount,
                    },
                  )
                : tr("No extra filters")}
            </span>
          </div>
        </div>
      </div>

      <AuditModuleTabs
        value={f.module}
        query={query.toString()}
        items={[
          { value: "", label: "All activity" },
          ...auditModules.map((module) => ({
            value: module,
            label:
              module === "developer_api"
                ? tr("Developer API access")
                : module === "site"
                  ? tr("Site settings")
                  : module === "draft"
                    ? "draft_module"
                    : module.charAt(0).toUpperCase() + module.slice(1),
          })),
        ]}
      />

      <section
        role="tabpanel"
        id="audit-modules-panel"
        aria-labelledby={`audit-modules-${f.module}`}
        tabIndex={0}
        className={styles.tabPanel}
      >
        <form
          className={`${styles.filterCard} ${controls.fields}`}
          method="get"
          key={query.toString()}
        >
          <input type="hidden" name="module" value={f.module} />
          <div className={styles.filterPrimaryRow}>
            <label className={`${styles.field} ${styles.editionField}`}>
              <span className={styles.fieldLabel}>{tr("Tournament")}</span>
              <select
                aria-label={tr("Tournament")}
                name="edition"
                defaultValue={f.edition}
              >
                <option value="">{tr("All authorized tournaments")}</option>
                {editions.map((e) => (
                  <option key={e.slug} value={e.slug}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.filterActions}>
              <button type="submit" className={controls.primary}>
                {tr("Filter")}
              </button>
              {(f.edition || moreFilters) && (
                <Link
                  className={`context-link ${styles.resetLink}`}
                  href={
                    f.module
                      ? `/admin/audit?module=${f.module}`
                      : "/admin/audit"
                  }
                  scroll={false}
                >
                  {tr("Reset filters")}
                </Link>
              )}
            </div>
          </div>

          {activeChips.length > 0 && (
            <div className={styles.activeChips}>
              {activeChips.map((chip) => (
                <span key={chip} className={styles.filterChip}>
                  {chip}
                </span>
              ))}
            </div>
          )}

          <details className={styles.moreFilters} open={moreFilters}>
            <summary className={styles.moreSummary}>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <span>{tr("More filters")}</span>
              {advFilterCount > 0 && (
                <span className={styles.moreBadge} aria-hidden="true">
                  {advFilterCount}
                </span>
              )}
            </summary>
            <div className={styles.moreFieldsGrid}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tr("Actor osu! ID")}</span>
                <input
                  name="actor"
                  inputMode="numeric"
                  pattern="[1-9][0-9]*"
                  defaultValue={f.actor}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tr("Action type")}</span>
                <input
                  name="action"
                  maxLength={80}
                  defaultValue={f.action}
                  placeholder={tr("e.g. captain_appoint")}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tr("From (UTC)")}</span>
                <input type="date" name="from" defaultValue={f.from} />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tr("Through (UTC)")}</span>
                <input type="date" name="to" defaultValue={f.to} />
              </label>
            </div>
          </details>
        </form>

        <div className={styles.eventsPanel}>
          <div className={styles.eventsToolbar}>
            <p className={styles.eventsCount}>
              {tr("{count, plural, one {# event} other {# events}}", {
                count: data.total,
              })}{" "}
              {tr(" · Page ")}
              {f.page}
            </p>
            <span className={styles.sortPill}>{tr("Newest first · UTC")}</span>
          </div>

          {data.rows.length > 0 ? (
            <>
              <div className={styles.columns} aria-hidden="true">
                <span>{tr("Time (UTC)")}</span>
                <span>{tr("Activity / entity")}</span>
                <span>{tr("Actor")}</span>
                <span>{tr("Tournament")}</span>
                <span />
              </div>
              <ol className={styles.eventsList} aria-label={tr("Audit events")}>
                {data.rows.map((event) => {
                  const changes = auditChanges(event.before, event.after);
                  const tone = auditActionTone(event.action);
                  const editionLabel = event.edition
                    ? (editionNames.get(event.edition) ?? event.edition)
                    : tr("Global");
                  return (
                    <li key={event.id}>
                      <details
                        className={`audit-event ${styles.auditEvent}`}
                        name="audit-event"
                      >
                        <summary className={styles.rowSummary}>
                          <time
                            className={styles.colTime}
                            dateTime={event.timestamp}
                            title={event.timestamp}
                          >
                            <span className={styles.timeDate}>
                              {event.timestamp.slice(0, 10)}
                            </span>
                            <span className={styles.timeClock}>
                              {event.timestamp.slice(11, 19)}
                            </span>
                          </time>
                          <span className={styles.colActivity}>
                            <span className={styles.activityTop}>
                              <span
                                className={styles.toneDot}
                                data-tone={tone}
                                aria-hidden="true"
                              />
                              <strong className={styles.actionTitle}>
                                {event.action.replaceAll("_", " ")}
                              </strong>
                              {changes.length > 0 && (
                                <span className={styles.diffCountBadge}>
                                  {tr(
                                    "{count, plural, one {# change} other {# changes}}",
                                    { count: changes.length },
                                  )}
                                </span>
                              )}
                            </span>
                            <span className={styles.entityMeta}>
                              {event.entityType.replaceAll("_", " ")}
                              {" · "}
                              {event.entityId}
                            </span>
                          </span>
                          <span className={styles.colActor}>
                            <span className={styles.actorName}>
                              {event.username ??
                                (event.actorId
                                  ? tr("Removed account")
                                  : tr("System / removed account"))}
                            </span>
                            {event.actorId && (
                              <span className={styles.actorId}>
                                {tr("osu! ID ")}
                                {event.actorId}
                              </span>
                            )}
                          </span>
                          <span className={styles.colEdition}>
                            <span
                              className={styles.editionPill}
                              data-global={!event.edition}
                            >
                              {editionLabel}
                            </span>
                          </span>
                          <span
                            className={styles.colChevron}
                            aria-hidden="true"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </span>
                        </summary>

                        <div className={styles.detailWrap}>
                          <div className={styles.detailBox}>
                            <div className={styles.detailBoxHeader}>
                              <h2>
                                {changes.length === 20
                                  ? tr("Up to 20 changed fields")
                                  : tr(
                                      "{count, plural, one {# changed field} other {# changed fields}}",
                                      { count: changes.length },
                                    )}
                              </h2>
                              <span className={styles.detailEntityTag}>
                                {event.entityType}
                                {" #"}
                                {event.entityId}
                              </span>
                            </div>

                            {changes.length > 0 ? (
                              <dl className={`detail-list ${styles.diffList}`}>
                                {changes.map((change) => (
                                  <div
                                    key={change.field}
                                    className={styles.diffItem}
                                  >
                                    <dt>{change.field.replaceAll("_", " ")}</dt>
                                    <dd>
                                      <span className={styles.valBefore}>
                                        {change.before}
                                      </span>
                                      {" → "}
                                      <span className={styles.valAfter}>
                                        {change.after}
                                      </span>
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            ) : (
                              <p className={styles.emptyChanges}>
                                {tr("No before/after changes recorded.")}
                              </p>
                            )}

                            <details className={styles.rawJsonWrap}>
                              <summary className={styles.rawJsonSummary}>
                                <span>{tr("Raw details (redacted)")}</span>
                                <span
                                  className={styles.jsonTag}
                                  aria-hidden="true"
                                >
                                  {"JSON"}
                                </span>
                              </summary>
                              <pre className={`audit-json ${styles.auditJson}`}>
                                {JSON.stringify(
                                  {
                                    before: event.before,
                                    after: event.after,
                                    detail: event.details,
                                  },
                                  null,
                                  2,
                                )}
                              </pre>
                            </details>
                          </div>
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ol>

              {(f.page > 1 ||
                f.page * pageSize < data.total ||
                data.total > 0) && (
                <nav
                  className={styles.paginationBar}
                  aria-label={tr("Audit pages")}
                >
                  <span className={styles.paginationInfo}>
                    {tr(
                      "Showing {start}–{end} of {total} · Page {page} of {pages}",
                      {
                        start: rangeStart,
                        end: rangeEnd,
                        total: data.total,
                        page: f.page,
                        pages: totalPages,
                      },
                    )}
                  </span>
                  <div className={styles.paginationActions}>
                    {f.page > 1 && (
                      <Link
                        className="button secondary"
                        href={`/admin/audit?${query}&page=${f.page - 1}`}
                        scroll={false}
                      >
                        {tr("← Previous")}
                      </Link>
                    )}
                    {f.page * pageSize < data.total && (
                      <Link
                        className="button secondary"
                        href={`/admin/audit?${query}&page=${f.page + 1}`}
                        scroll={false}
                      >
                        {tr("Next →")}
                      </Link>
                    )}
                  </div>
                </nav>
              )}
            </>
          ) : (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon} aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <p className={styles.emptyTitle}>
                {tr("No matching audit events.")}
              </p>
              <p className={styles.emptyHint}>
                {tr(
                  "Try broadening the date range, switching modules, or resetting filters.",
                )}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
