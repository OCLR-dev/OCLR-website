"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import {
  REFEREE_KEY_RULE_CONTENT_MAX,
  REFEREE_KEY_RULE_MAX_ITEMS,
  REFEREE_KEY_RULE_TITLE_MAX,
  createDefaultRefereeKeyRulesTemplate,
  reorderRefereeKeyRuleItems,
  type RefereeKeyRuleItem,
  type RefereeKeyRulesTemplate,
  type RoundKeyRules,
} from "@/lib/referee-key-rules-model";
import { ReadOnlyFields, useStaffReadOnly } from "./staff-read-only";
import styles from "./round-key-rules-editor.module.css";

function createRuleId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeItems(
  items: readonly RefereeKeyRuleItem[],
): RefereeKeyRuleItem[] {
  return items.map((item) => ({
    id: item.id.trim(),
    title: item.title.trim(),
    content: item.content.trim(),
  }));
}

function itemsEqual(
  a: readonly RefereeKeyRuleItem[],
  b: readonly RefereeKeyRuleItem[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (item, index) =>
      item.id === b[index]?.id &&
      item.title === b[index]?.title &&
      item.content === b[index]?.content,
  );
}

export function RoundKeyRulesEditor({
  slug,
  initial,
  template,
  onTemplateSaved,
}: {
  slug: string;
  initial: RoundKeyRules;
  template?: RefereeKeyRulesTemplate;
  onTemplateSaved?: (template: RefereeKeyRulesTemplate) => void;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const readOnly = useStaffReadOnly();
  const [saved, setSaved] = useState<RoundKeyRules>(initial);
  const [items, setItems] = useState<RefereeKeyRuleItem[]>(() =>
    initial.items.map((item) => ({ ...item })),
  );
  const [busy, setBusy] = useState(false);
  const [templateConfirmation, setTemplateConfirmation] = useState<
    { action: "load" } | { action: "update"; revision: number } | null
  >(null);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    error: boolean;
    message: string;
  } | null>(null);

  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const titleInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const normalized = normalizeItems(items);
  const hasInvalidItem = normalized.some(
    (item) =>
      !item.title ||
      !item.content ||
      item.title.length > REFEREE_KEY_RULE_TITLE_MAX ||
      item.content.length > REFEREE_KEY_RULE_CONTENT_MAX,
  );
  const dirty = !itemsEqual(normalized, saved.items);
  const canAddMore = items.length < REFEREE_KEY_RULE_MAX_ITEMS;
  const canUpdateTemplate =
    template && !hasInvalidItem && !itemsEqual(normalized, template.items);

  function applyTemplate() {
    if (readOnly || busy) return;
    setItems(
      template?.items.map((item) => ({ ...item })) ??
        createDefaultRefereeKeyRulesTemplate(),
    );
    setTemplateConfirmation(null);
    setAttemptedSave(false);
    setFeedback(null);
  }

  function handleLoadTemplateClick() {
    if (readOnly || busy) return;
    if (items.length > 0) {
      setTemplateConfirmation({ action: "load" });
      return;
    }
    applyTemplate();
  }

  function handleAddRule() {
    if (readOnly || busy || !canAddMore) return;
    const id = createRuleId();
    setItems((current) => [...current, { id, title: "", content: "" }]);
    setTemplateConfirmation(null);
    setFeedback(null);
    requestAnimationFrame(() => {
      titleInputRefs.current.get(id)?.focus();
    });
  }

  function handleUpdateItem(
    id: string,
    field: "title" | "content",
    value: string,
  ) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
    setFeedback(null);
  }

  function handleDeleteItem(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
    setFeedback(null);
  }

  function handleMove(fromIndex: number, toIndex: number) {
    if (readOnly || busy) return;
    setItems((current) =>
      reorderRefereeKeyRuleItems(current, fromIndex, toIndex),
    );
    setFeedback(null);
  }

  function handleRevert() {
    setItems(saved.items.map((item) => ({ ...item })));
    setTemplateConfirmation(null);
    setAttemptedSave(false);
    setFeedback(null);
  }

  async function handleSave(templateRevision?: number) {
    if (readOnly || busy) return;
    const savingTemplate = templateRevision !== undefined;
    setAttemptedSave(true);
    if (hasInvalidItem) {
      setFeedback({
        error: true,
        message: tr("Fill in both the label and rule text for every item."),
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    if (savingTemplate) setTemplateConfirmation(null);
    try {
      const response = await fetch(
        savingTemplate
          ? `/api/admin/tournaments/${slug}/key-rules-template`
          : `/api/admin/tournaments/${slug}/rounds/${saved.roundId}/key-rules`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: templateRevision ?? saved.revision,
            items: normalized,
            ...(savingTemplate && { confirmed: true }),
          }),
        },
      );
      const body: RefereeKeyRulesTemplate & { error?: string } =
        await response.json();
      if (!response.ok) {
        if (
          savingTemplate &&
          body.error === "The organizer template changed. Refresh before saving."
        ) {
          router.refresh();
          setFeedback({
            error: true,
            message: tr("The organizer template changed. Refresh before saving."),
          });
          return;
        }
        throw new Error(body.error);
      }
      if (savingTemplate) {
        onTemplateSaved?.(body);
      } else {
        setSaved({
          roundId: saved.roundId,
          revision: body.revision,
          items: body.items,
        });
        setItems(body.items.map((item) => ({ ...item })));
      }
      setAttemptedSave(false);
      setTemplateConfirmation(null);
      setFeedback({
        error: false,
        message: savingTemplate
          ? tr("Organizer template updated.")
          : tr("Round key rules saved."),
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        error: true,
        message:
          error instanceof Error && error.message
            ? tr(error.message)
            : savingTemplate
              ? tr("Unable to update the organizer template.")
              : tr("Unable to save round key rules."),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <ReadOnlyFields>
      <div className={styles.editor}>
        <div className={styles.intro}>
          <p className={styles.hint}>
            {tr(
              "Shown in the bottom-left key rules widget on the Referee Panel in this exact order. Drag the handle or use the arrow buttons to reorder.",
            )}
          </p>
          <div className={styles.toolbarActions}>
            <button
              type="button"
              className={`secondary ${styles.toolbarBtn}`}
              disabled={readOnly || busy}
              onClick={handleLoadTemplateClick}
            >
              {tr("Load organizer template")}
            </button>
            {template && (
              <button
                type="button"
                className={`secondary ${styles.toolbarBtn}`}
                disabled={readOnly || busy || !canUpdateTemplate}
                onClick={() =>
                  setTemplateConfirmation({
                    action: "update",
                    revision: template.revision,
                  })
                }
              >
                {tr("Update organizer template")}
              </button>
            )}
            <button
              type="button"
              className={`secondary ${styles.toolbarBtn}`}
              disabled={readOnly || busy || !canAddMore}
              onClick={handleAddRule}
            >
              {tr("+ Add rule")}
            </button>
          </div>
        </div>

        {saved.revision === 0 && (
          <p className={`notice ${styles.draftNotice}`}>
            {tr(
              "No key rules are saved for this round yet. Load the organizer template or add custom items, then save to display them in the Referee Panel.",
            )}
          </p>
        )}

        {templateConfirmation && (
          <div className={styles.templateConfirm} role="region">
            <p>
              {templateConfirmation.action === "update"
                ? tr("Use these rules as the organizer template for this edition?")
                : tr("Replace the current draft items with the organizer template?")}
            </p>
            <div className={styles.templateConfirmActions}>
              <button
                type="button"
                className={styles.toolbarBtn}
                disabled={
                  readOnly ||
                  busy ||
                  (templateConfirmation.action === "update" && !canUpdateTemplate)
                }
                onClick={() => {
                  if (templateConfirmation.action === "load") applyTemplate();
                  else void handleSave(templateConfirmation.revision);
                }}
              >
                {templateConfirmation.action === "update"
                  ? tr("Update organizer template")
                  : tr("Replace draft")}
              </button>
              <button
                type="button"
                className={`secondary ${styles.toolbarBtn}`}
                disabled={busy}
                onClick={() => setTemplateConfirmation(null)}
              >
                {tr("Cancel")}
              </button>
            </div>
          </div>
        )}

        {items.length > 0 ? (
          <ol
            className={styles.list}
            aria-label={tr("Round key rules list")}
          >
            {items.map((item, index) => {
              const titleInvalid = attemptedSave && !item.title.trim();
              const contentInvalid = attemptedSave && !item.content.trim();
              return (
                <li
                  key={item.id}
                  ref={(node) => {
                    if (node) rowRefs.current.set(item.id, node);
                    else rowRefs.current.delete(item.id);
                  }}
                  className={styles.row}
                  data-dragging={draggingIndex === index ? "true" : undefined}
                  data-drop-target={
                    dragOverIndex === index && draggingIndex !== index
                      ? "true"
                      : undefined
                  }
                  onDragOver={(event) => {
                    if (draggingIndex === null || readOnly || busy) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    if (dragOverIndex !== index) setDragOverIndex(index);
                  }}
                  onDragLeave={(event) => {
                    if (
                      !event.currentTarget.contains(
                        event.relatedTarget as Node | null,
                      ) &&
                      dragOverIndex === index
                    ) {
                      setDragOverIndex(null);
                    }
                  }}
                  onDrop={(event) => {
                    if (draggingIndex === null || readOnly || busy) return;
                    event.preventDefault();
                    handleMove(draggingIndex, index);
                    setDraggingIndex(null);
                    setDragOverIndex(null);
                  }}
                >
                  <span
                    className={styles.dragHandle}
                    draggable={!readOnly && !busy}
                    role="button"
                    tabIndex={readOnly || busy ? -1 : 0}
                    aria-disabled={readOnly || busy ? "true" : undefined}
                    aria-label={tr("Drag to reorder rule {index}", {
                      index: index + 1,
                    })}
                    title={tr("Drag to reorder")}
                    onDragStart={(event) => {
                      if (readOnly || busy) {
                        event.preventDefault();
                        return;
                      }
                      setDraggingIndex(index);
                      setDragOverIndex(index);
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", item.id);
                      const rowNode = rowRefs.current.get(item.id);
                      if (rowNode && event.dataTransfer.setDragImage) {
                        event.dataTransfer.setDragImage(rowNode, 24, 20);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggingIndex(null);
                      setDragOverIndex(null);
                    }}
                    onKeyDown={(event) => {
                      if (readOnly || busy) return;
                      if (event.key === "ArrowUp" && index > 0) {
                        event.preventDefault();
                        handleMove(index, index - 1);
                      } else if (
                        event.key === "ArrowDown" &&
                        index < items.length - 1
                      ) {
                        event.preventDefault();
                        handleMove(index, index + 1);
                      }
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <circle cx="5.5" cy="3.5" r="1.35" />
                      <circle cx="10.5" cy="3.5" r="1.35" />
                      <circle cx="5.5" cy="8" r="1.35" />
                      <circle cx="10.5" cy="8" r="1.35" />
                      <circle cx="5.5" cy="12.5" r="1.35" />
                      <circle cx="10.5" cy="12.5" r="1.35" />
                    </svg>
                  </span>

                  <span className={styles.orderBadge} aria-hidden="true">
                    {index + 1}
                  </span>

                  <div className={`${styles.fieldWrap} ${styles.titleField}`}>
                    <label className="sr-only" htmlFor={`${item.id}-title`}>
                      {tr("Rule item label {index}", { index: index + 1 })}
                    </label>
                    <input
                      id={`${item.id}-title`}
                      ref={(node) => {
                        if (node) titleInputRefs.current.set(item.id, node);
                        else titleInputRefs.current.delete(item.id);
                      }}
                      type="text"
                      value={item.title}
                      maxLength={REFEREE_KEY_RULE_TITLE_MAX}
                      disabled={readOnly || busy}
                      aria-invalid={titleInvalid ? "true" : undefined}
                      placeholder={tr("Item (e.g. Timer)")}
                      onChange={(event) =>
                        handleUpdateItem(item.id, "title", event.target.value)
                      }
                    />
                  </div>

                  <div className={`${styles.fieldWrap} ${styles.contentField}`}>
                    <label className="sr-only" htmlFor={`${item.id}-content`}>
                      {tr("Rule item description {index}", {
                        index: index + 1,
                      })}
                    </label>
                    <textarea
                      id={`${item.id}-content`}
                      rows={1}
                      value={item.content}
                      maxLength={REFEREE_KEY_RULE_CONTENT_MAX}
                      disabled={readOnly || busy}
                      aria-invalid={contentInvalid ? "true" : undefined}
                      placeholder={tr("Enter concise key rule details")}
                      onChange={(event) =>
                        handleUpdateItem(item.id, "content", event.target.value)
                      }
                    />
                  </div>

                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={readOnly || busy || index === 0}
                      aria-label={tr("Move rule {index} up", {
                        index: index + 1,
                      })}
                      title={tr("Move up")}
                      onClick={() => handleMove(index, index - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={readOnly || busy || index === items.length - 1}
                      aria-label={tr("Move rule {index} down", {
                        index: index + 1,
                      })}
                      title={tr("Move down")}
                      onClick={() => handleMove(index, index + 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.deleteBtn}`}
                      disabled={readOnly || busy}
                      aria-label={tr("Delete rule {index}", {
                        index: index + 1,
                      })}
                      title={tr("Delete")}
                      onClick={() => handleDeleteItem(item.id)}
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className={styles.empty}>
            <p>{tr("No key rule items in this round.")}</p>
            <div className={styles.emptyActions}>
              <button
                type="button"
                className={`secondary ${styles.toolbarBtn}`}
                disabled={readOnly || busy}
                onClick={applyTemplate}
              >
                {tr("Load organizer template")}
              </button>
              <button
                type="button"
                className={`secondary ${styles.toolbarBtn}`}
                disabled={readOnly || busy}
                onClick={handleAddRule}
              >
                {tr("+ Add rule")}
              </button>
            </div>
          </div>
        )}

        <div className={styles.footer}>
          <p
            className={styles.statusText}
            data-tone={
              attemptedSave && hasInvalidItem
                ? "error"
                : dirty
                  ? "dirty"
                  : undefined
            }
          >
            {attemptedSave && hasInvalidItem
              ? tr("Fill in both the label and rule text for every item.")
              : dirty
                ? tr("Unsaved changes ({count} items)", {
                    count: items.length,
                  })
                : saved.revision > 0
                  ? tr("Saved ({count} items · v{revision})", {
                      count: saved.items.length,
                      revision: saved.revision,
                    })
                  : tr("Not saved yet")}
          </p>
          <div className={styles.footerActions}>
            <button
              type="button"
              className={`secondary ${styles.toolbarBtn}`}
              disabled={readOnly || busy || !dirty}
              onClick={handleRevert}
            >
              {tr("Revert")}
            </button>
            <button
              type="button"
              className={styles.toolbarBtn}
              disabled={readOnly || busy || !dirty}
              onClick={() => void handleSave()}
            >
              {busy ? tr("Saving...") : tr("Save key rules")}
            </button>
          </div>
        </div>

        {feedback && (
          <p
            className={`${styles.feedback}${feedback.error ? " error-text" : ""}`}
            role={feedback.error ? "alert" : "status"}
          >
            {feedback.message}
          </p>
        )}
      </div>
    </ReadOnlyFields>
  );
}
