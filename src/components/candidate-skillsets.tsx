"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  canonicalSkillsets,
  skillsetGroups,
  skillsetLabels,
  skillsetTags,
  type SkillsetTag,
} from "@/lib/mappool-skillsets";
import { Spinner } from "./spinner";
import { WorkbenchActionIcon } from "./workbench-action-icon";
import styles from "./mappool-workbench.module.css";

const MAX_INLINE_TAGS = 3;

const tagGroupByTag = new Map<SkillsetTag, string>(
  skillsetGroups.flatMap((group) =>
    group.tags.map((tag) => [tag, group.name] as const),
  ),
);

export function CandidateSkillsets({
  candidateId,
  title,
  tags,
  version,
  url,
  writable,
  inline = false,
  maxInlineTags = MAX_INLINE_TAGS,
  buildPayload,
  onSaved,
  onChange,
}: {
  candidateId?: string;
  title: string;
  tags: SkillsetTag[];
  version: number;
  url: string;
  writable: boolean;
  inline?: boolean;
  maxInlineTags?: number;
  buildPayload?: (
    tags: SkillsetTag[],
    expectedVersion: number,
  ) => Record<string, unknown>;
  onSaved?: (tags: SkillsetTag[]) => void;
  onChange: () => Promise<void>;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<SkillsetTag[]>([]);
  const [query, setQuery] = useState("");
  const [expectedVersion, setVersion] = useState(version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    const opener = trigger.current;
    node.showModal();
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  function close() {
    if (!busy) setOpen(false);
  }
  async function save() {
    if (busy || !writable) return;
    setBusy(true);
    setError("");
    let saved = false;
    const nextTags = canonicalSkillsets(draft);
    const payload = buildPayload
      ? buildPayload(nextTags, expectedVersion)
      : {
          action: "skillsets",
          candidateId,
          tags: nextTags,
          expectedVersion,
        };
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 409) await onChange().catch(() => {});
        throw new Error(
          result?.error ??
            "This request could not be completed. Please try again.",
        );
      }
      // Close after a successful write; a subsequent list-refresh error must not
      // offer another save against the now-stale version.
      saved = true;
      setOpen(false);
      onSaved?.(nextTags);
      await onChange();
    } catch (e) {
      setError(
        saved
          ? tr("Tags saved, but the list could not refresh. Reload this page.")
          : e instanceof Error
            ? e.message
            : "This request could not be completed. Please try again.",
      );
    } finally {
      setBusy(false);
      if (saved) requestAnimationFrame(() => trigger.current?.focus());
    }
  }

  function openEditor() {
    setDraft(canonicalSkillsets(tags));
    setQuery("");
    setVersion(version);
    setError("");
    setOpen(true);
  }

  const orderedDraft = canonicalSkillsets(draft);
  const savedCanonical = canonicalSkillsets(tags);
  const isDirty =
    orderedDraft.length !== savedCanonical.length ||
    orderedDraft.some((tag, index) => tag !== savedCanonical[index]);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredGroups = skillsetGroups
    .map((group) => {
      const groupMatches =
        !normalizedQuery || group.name.toLowerCase().includes(normalizedQuery);
      const matchingTags = groupMatches
        ? group.tags
        : group.tags.filter(
            (tag) =>
              skillsetLabels[tag].toLowerCase().includes(normalizedQuery) ||
              tag.includes(normalizedQuery),
          );
      return { ...group, matchingTags };
    })
    .filter((group) => group.matchingTags.length > 0);

  const visibleTags = inline ? tags.slice(0, maxInlineTags) : tags;
  const hiddenTags = inline ? tags.slice(maxInlineTags) : [];

  const dialogNode = open && (
    <dialog
      ref={dialog}
      className={styles.skillsetDialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      aria-busy={busy}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target !== dialog.current) return;
        const box = dialog.current.getBoundingClientRect();
        if (
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        )
          close();
      }}
    >
      <header className={styles.skillsetHeading}>
        <div className={styles.skillsetTitleWrap}>
          <span className={styles.skillsetIconBadge} aria-hidden="true">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
              <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
            </svg>
          </span>
          <div className={styles.skillsetTitleStack}>
            <div className={styles.skillsetTitleRow}>
              <h2 id={`${id}-title`}>{tr("Edit skillset tags")}</h2>
              <span className={styles.skillsetCountPill} aria-hidden="true">
                {orderedDraft.length}
                {" / "}
                {skillsetTags.length}
              </span>
            </div>
            <p id={`${id}-description`} className={styles.skillsetSubtitle}>
              <span className={styles.skillsetMapChip}>{title}</span>
              <span>{tr("Select multiple tags.")}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          className={`secondary ${styles.skillsetClose}`}
          aria-label={tr("Close")}
          onClick={close}
          disabled={busy}
        >
          {"×"}
        </button>
      </header>
      <div className={styles.skillsetBody}>
        <div className={styles.skillsetToolbarCard}>
          <div className={styles.skillsetSearchWrap}>
            <span className={styles.skillsetSearchIcon} aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </span>
            <input
              ref={searchInput}
              type="search"
              className={styles.skillsetSearchInput}
              aria-label={tr("Filter skillset tags")}
              placeholder={tr("Filter skillset tags")}
              value={query}
              disabled={busy}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className={`secondary ${styles.skillsetSearchClear}`}
                aria-label={tr("Clear filters")}
                disabled={busy}
                onClick={() => {
                  setQuery("");
                  searchInput.current?.focus();
                }}
              >
                {"×"}
              </button>
            )}
          </div>
          <div className={styles.skillsetSelectedTray}>
            <span className={styles.skillsetTrayLabel}>{tr("Selected")}</span>
            {orderedDraft.length > 0 ? (
              orderedDraft.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`secondary ${styles.skillsetSelectedPill}`}
                  data-group={tagGroupByTag.get(tag)}
                  aria-label={tr("Remove {label}", {
                    label: skillsetLabels[tag],
                  })}
                  disabled={busy}
                  onClick={() =>
                    setDraft((values) =>
                      values.filter((value) => value !== tag),
                    )
                  }
                >
                  <span
                    className={styles.skillsetSelectedDot}
                    aria-hidden="true"
                  />
                  <span>{skillsetLabels[tag]}</span>
                  <span className={styles.skillsetSelectedX} aria-hidden="true">
                    {"×"}
                  </span>
                </button>
              ))
            ) : (
              <span className={styles.skillsetEmptySelected}>
                {tr("No skillset tags yet.")}
              </span>
            )}
          </div>
        </div>
        <fieldset disabled={busy} className={styles.skillsetFields}>
          <legend className="sr-only">{tr("Skillset Tags")}</legend>
          {filteredGroups.length > 0 ? (
            filteredGroups.map((group) => {
              const selectedInGroup = group.tags.filter((tag) =>
                orderedDraft.includes(tag),
              ).length;
              return (
                <fieldset
                  key={group.name}
                  className={styles.skillsetGroup}
                  data-group={group.name}
                  data-has-selected={selectedInGroup > 0 ? "true" : undefined}
                >
                  <legend className={styles.skillsetGroupLegend}>
                    <span className={styles.skillsetGroupTitle}>
                      <span
                        className={styles.skillsetGroupDot}
                        aria-hidden="true"
                      />
                      {group.name}
                    </span>
                    <span
                      className={styles.skillsetGroupCount}
                      aria-hidden="true"
                    >
                      {selectedInGroup}
                      {" / "}
                      {group.tags.length}
                    </span>
                  </legend>
                  <div className={styles.skillsetChoices}>
                    {group.matchingTags.map((tag) => {
                      const active = orderedDraft.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`secondary ${styles.skillsetChoice}`}
                          aria-pressed={active}
                          onClick={() =>
                            setDraft((values) =>
                              values.includes(tag)
                                ? values.filter((value) => value !== tag)
                                : canonicalSkillsets([...values, tag]),
                            )
                          }
                        >
                          {active && (
                            <span
                              className={styles.skillsetCheckIcon}
                              aria-hidden="true"
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            </span>
                          )}
                          {skillsetLabels[tag]}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })
          ) : (
            <p className={styles.skillsetNoMatch}>
              {tr("No matching skillset tags.")}
            </p>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="notice error-text">
            {tr(error)}
          </p>
        )}
      </div>
      <footer className={styles.skillsetFooter}>
        <div className={styles.skillsetFooterStatus}>
          <span className="small muted" role="status">
            {tr("{count} tags selected", { count: orderedDraft.length })}
          </span>
          {isDirty && (
            <span className={styles.skillsetDirtyBadge}>
              {tr("Unsaved changes")}
            </span>
          )}
        </div>
        <div className={styles.skillsetActions}>
          <button
            type="button"
            className={`secondary mappool-icon-action ${styles.skillsetClearBtn}`}
            aria-label={tr("Clear selection")}
            title={tr("Clear selection")}
            disabled={busy || !orderedDraft.length}
            onClick={() => setDraft([])}
          >
            <WorkbenchActionIcon kind="clear" />
          </button>
          <button
            type="button"
            className={`secondary ${styles.skillsetCancelBtn}`}
            disabled={busy}
            onClick={close}
          >
            {tr("Cancel")}
          </button>
          <button
            type="button"
            className={styles.skillsetApplyBtn}
            disabled={busy || !writable}
            aria-busy={busy}
            onClick={() => void save()}
          >
            {busy ? <Spinner compact /> : tr("Apply tags")}
          </button>
        </div>
      </footer>
    </dialog>
  );

  if (inline) {
    const toggleLabel = expanded
      ? tr("Collapse skillset tags")
      : tr("Expand skillset tags");
    return (
      <div
        className={styles.inlineSkillsets}
        role="group"
        aria-label={tr("Skillset Tags")}
      >
        {visibleTags.map((tag) => (
          <span key={tag} className={styles.inlineSkillChip}>
            {skillsetLabels[tag]}
          </span>
        ))}
        {hiddenTags.length > 0 && (
          <button
            type="button"
            className={`secondary ${styles.inlineSkillMore}`}
            aria-expanded={expanded}
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={(event) => {
              event.stopPropagation();
              setExpanded((value) => !value);
            }}
          >
            {expanded ? "−" : `+${hiddenTags.length}`}
          </button>
        )}
        {expanded &&
          hiddenTags.map((tag) => (
            <span key={tag} className={styles.inlineSkillChip}>
              {skillsetLabels[tag]}
            </span>
          ))}
        {writable && (
          <button
            type="button"
            className={`secondary ${styles.inlineSkillEdit}`}
            ref={trigger}
            aria-label={tr("Edit tags")}
            title={tr("Edit tags")}
            onClick={(event) => {
              event.stopPropagation();
              openEditor();
            }}
            disabled={busy}
          >
            {"+ "}
            {tr("Edit tags")}
          </button>
        )}
        {!open && error && (
          <p role="alert" className="notice error-text">
            {tr(error)}
          </p>
        )}
        {dialogNode}
      </div>
    );
  }

  return (
    <section className={styles.skillsets} aria-labelledby={`${id}-summary`}>
      <div className={styles.discussionHeading}>
        <h3 id={`${id}-summary`}>{tr("Skillset Tags")}</h3>
        {writable && (
          <button
            type="button"
            className="secondary"
            ref={trigger}
            onClick={openEditor}
            disabled={busy}
          >
            {tr("Edit tags")}
          </button>
        )}
      </div>
      <div className={styles.skillsetSummary}>
        {tags.length ? (
          tags.map((tag) => <span key={tag}>{skillsetLabels[tag]}</span>)
        ) : (
          <p className="small muted">{tr("No skillset tags yet.")}</p>
        )}
      </div>
      {!open && error && (
        <p role="alert" className="notice error-text">
          {tr(error)}
        </p>
      )}
      {dialogNode}
    </section>
  );
}
