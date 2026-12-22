"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { RoundRefereeRule } from "@/lib/round-referee-policy";
import { RefereeBindingForm } from "./referee-binding-form";
import type { RefereeMap, RefereePolicy } from "@/lib/referee-model";
import { refereeDefaults } from "@/lib/referee-defaults";
import { RefereePolicyEditor } from "./referee-policy-editor";
import styles from "./referee-policy-editor.module.css";
import { ReadOnlyFields } from "./staff-read-only";

export function RoundRefereePolicy({
  slug,
  rule,
  maps,
  refereeTemplate = "standard",
  roundVersion,
}: {
  slug: string;
  rule: RoundRefereeRule;
  maps: (RefereeMap & { poolName?: string })[];
  refereeTemplate?: "standard" | "split-v1";
  roundVersion: number;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState(rule);
  const [savedRoundVersion, setSavedRoundVersion] = useState(roundVersion);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    error: boolean;
    message: string;
  } | null>(null);
  async function save(policy: RefereePolicy) {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${slug}/rounds/${rule.roundId}/referee-policy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: saved.revision,
            expectedDraft: saved.pending?.digest,
            policy,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? "Unable to save referee changes.");
      setSaved({
        ...saved,
        pending: undefined,
        revision: body.revision,
        policy: body.policy,
        series: body.series === undefined ? saved.series : body.series,
      });
      if (body.roundVersion !== undefined)
        setSavedRoundVersion(body.roundVersion);
      setFeedback({
        error: false,
        message: tr("Round referee policy saved."),
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        error: true,
        message: tr(
          error instanceof Error
            ? error.message
            : "Unable to save referee changes.",
        ),
      });
    } finally {
      setBusy(false);
    }
  }
  const defaults = refereeDefaults(refereeTemplate, saved.series);
  return (
    <div className={styles.wrapper}>
      {!saved.policy && !saved.pending && (
        <div className={styles.draftBanner}>
          <p className={styles.draftBannerLead}>
            {defaults
              ? tr(
                  "Review the split-v1 draft before saving. Each team bans, picks, then bans again.",
                )
              : refereeTemplate === "split-v1"
                ? tr(
                    "No policy saved. The split-v1 template requires BO11 or BO13.",
                  )
                : tr("No referee policy is saved for this round.")}
          </p>
          {defaults && (
            <>
              <p className={styles.draftBannerNote}>
                {tr(
                  "Room size and start countdown are tool defaults. Confirm them separately from disconnect replay allowances.",
                )}
              </p>
              <p className={styles.draftBannerNote}>
                {tr(
                  "Review category Ban limits, disconnect replays, pauses and EX conditions against the published rules.",
                )}
              </p>
            </>
          )}
        </div>
      )}
      <ReadOnlyFields>
        {saved.pending ? (
          <RefereeBindingForm
            draft={saved.pending}
            maps={maps}
            busy={busy}
            onSave={save}
          />
        ) : (
          <RefereePolicyEditor
            key={`${saved.revision}-${savedRoundVersion}-${refereeTemplate}`}
            policy={saved.policy}
            defaults={defaults}
            maps={maps}
            series={saved.series}
            busy={busy}
            onSave={save}
          />
        )}
      </ReadOnlyFields>
      {saved.series?.type !== "first_to" && (
        <div className={styles.fallbackActions}>
          <a
            className="button secondary"
            href={`/admin/tournaments/${slug}/matches`}
          >
            {tr("Configure scoring rules")}
          </a>
        </div>
      )}
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={styles.feedbackRow}
          data-error={feedback.error ? "true" : undefined}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
