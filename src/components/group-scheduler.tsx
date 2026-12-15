"use client";

import { formatTimeZoneLabel, localDateTime } from "@/lib/edition-time";
import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import styles from "./team-workspace.module.css";
import type { GroupSchedulePreview } from "@/lib/fixture-write-contracts";
import { defaultGroupScheduleTimes } from "@/lib/group-schedule-model";
import { ConfirmMutation } from "./confirm-mutation";
import { jsonMutationRequest } from "./json-mutation-request";
import { PendingButtonLabel } from "./pending-button-label";

type ScheduleState = {
  roundId: string;
  pending?: boolean;
  preview?: GroupSchedulePreview;
  error?: string;
  saved?: boolean;
};

export function GroupScheduler({
  slug,
  stageId,
  version,
  rounds,
  teams,
  timeZone,
  disabled,
}: {
  slug: string;
  stageId: string;
  version: number;
  rounds: readonly { id: string; name: string }[];
  teams: readonly { id: string; name: string }[];
  timeZone: string;
  disabled: boolean;
}) {
  const tr = useAppTranslations();
  const formId = useId();
  const [schedule, setSchedule] = useState<ScheduleState>({
    roundId: rounds[0]?.id ?? "",
  });
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [times, setTimes] = useState<string[]>([...defaultGroupScheduleTimes]);
  const { roundId, pending = false, preview, error, saved } = schedule;
  const selectedRoundId = rounds.some((round) => round.id === roundId)
    ? roundId
    : (rounds[0]?.id ?? "");
  if (selectedRoundId !== roundId) setSchedule({ roundId: selectedRoundId });
  const url = `/api/admin/tournaments/${slug}/matches`;
  const timeSlots = times.filter(Boolean);
  const duplicateTimes = new Set(timeSlots).size !== timeSlots.length;
  const invertedDates = Boolean(startDate && endDate && endDate < startDate);
  const fields = {
    stageId,
    expectedVersion: version,
    roundId,
    startDate,
    endDate,
    times: timeSlots,
  };
  const canPreview =
    !disabled &&
    !pending &&
    roundId &&
    startDate &&
    endDate &&
    !invertedDates &&
    timeSlots.length > 0 &&
    !duplicateTimes;
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));

  async function previewSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canPreview) return;
    const request = { roundId, pending: true };
    setSchedule(request);
    let result: ScheduleState;
    try {
      const response = await jsonMutationRequest(url, {
        ...fields,
        action: "preview_group_schedule",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      result = { roundId, preview: data };
    } catch (failure) {
      result = {
        roundId,
        error:
          failure instanceof Error
            ? failure.message
            : "The action could not be completed.",
      };
    }
    // A refresh may have selected a different round while this request was in flight.
    setSchedule((current) => (current === request ? result : current));
  }

  const days = new Map<string, GroupSchedulePreview["matches"]>();
  for (const match of preview?.matches ?? []) {
    const day = localDateTime(match.scheduledAt, timeZone).slice(0, 10);
    const matches = days.get(day) ?? [];
    matches.push(match);
    days.set(day, matches);
  }
  return (
    <section className={styles.scheduler}>
      <ol className={styles.steps} aria-label={tr("Automatic group schedule")}>
        {[
          tr("Schedule settings"),
          tr("Preview group schedule"),
          tr("Create group matches"),
        ].map((step, index) => (
          <li
            key={step}
            aria-current={
              index === (saved ? 2 : preview ? 1 : 0) ? "step" : undefined
            }
          >
            <b>{index + 1}</b>
            {step}
          </li>
        ))}
      </ol>
      <div className={`form-stack group-scheduler-body ${styles.schedCard}`}>
        {disabled && (
          <p className="small muted" style={{ margin: 0 }}>
            {tr("Save group assignments before scheduling matches.")}
          </p>
        )}
        <p className={`small muted ${styles.schedMetaRow}`}>
          <span>
            {tr(
              "Matches use Saturday and Sunday slots within these dates. Each team can play at most once per day.",
            )}
          </span>
          <span className={styles.pill}>
            {tr("Time zone")}{" "}
            <bdi>
              {formatTimeZoneLabel(
                timeZone,
                startDate ? startDate + "T12:00:00Z" : new Date().toISOString(),
              )}
            </bdi>
          </span>
        </p>
        <form
          id={formId}
          className="form-stack"
          onSubmit={previewSchedule}
          onChange={() =>
            setSchedule((current) => ({ roundId: current.roundId }))
          }
        >
          <fieldset
            className="form-stack staff-readonly-fields"
            disabled={disabled || pending}
          >
            <div className={styles.scheduleFields}>
              <label className="field">
                <span>{tr("Competition round")}</span>
                <select
                  value={roundId}
                  onChange={(event) =>
                    setSchedule({ roundId: event.target.value })
                  }
                >
                  {!rounds.length && (
                    <option value="">{tr("No rounds configured")}</option>
                  )}
                  {rounds.map((round) => (
                    <option key={round.id} value={round.id}>
                      {round.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{tr("Schedule start date")}</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </label>
              <label className="field">
                <span>{tr("Schedule end date")}</span>
                <input
                  type="date"
                  required
                  min={startDate || undefined}
                  value={endDate}
                  aria-invalid={invertedDates || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </label>
            </div>
            {invertedDates && (
              <p className="small error-text" role="alert">
                {tr("The end date must be on or after the start date.")}
              </p>
            )}
            <div className="form-grid">
              {times.map((time, index) => (
                <label key={index} className="field">
                  <span>
                    {tr("Match time {number}", { number: index + 1 })}
                  </span>
                  <input
                    type="time"
                    value={time}
                    aria-invalid={duplicateTimes}
                    onChange={(event) => {
                      setTimes(
                        times.map((value, slot) =>
                          slot === index ? event.target.value : value,
                        ),
                      );
                    }}
                  />
                </label>
              ))}
            </div>
            {duplicateTimes && (
              <p className="small error-text">
                {tr("Choose distinct match times.")}
              </p>
            )}
          </fieldset>
        </form>
        <div className={styles.schedFooter}>
          <button
            type="submit"
            form={formId}
            className={
              preview && preview.matches.length > 0
                ? `secondary ${styles.compactBtn}`
                : styles.primaryBtn
            }
            disabled={!canPreview}
            aria-busy={pending}
          >
            <PendingButtonLabel pending={pending}>
              {tr("Preview group schedule")}
            </PendingButtonLabel>
          </button>
          {preview && preview.matches.length > 0 && (
            <ConfirmMutation
              className={styles.primaryBtn}
              title={tr("Create these group matches?")}
              label={tr("Create group matches")}
              description={tr(
                "Create {count} unpublished group matches from this preview?",
                { count: preview.matches.length },
              )}
              url={url}
              payload={{
                ...fields,
                action: "create_group_schedule",
                expectedFingerprint: preview.fingerprint,
                confirmed: true,
              }}
              loadingFeedback="button"
              disabled={!canPreview}
              onSuccess={() => {
                setSchedule((current) =>
                  current === schedule ? { roundId, saved: true } : current,
                );
              }}
            />
          )}
        </div>
        {error && (
          <p className="notice error-text" role="alert">
            {tr(error)}
          </p>
        )}
        {saved && (
          <div role="status" className="notice">
            {tr("Group matches created.")}{" "}
            <Link
              className="text-link"
              href={`/admin/tournaments/${slug}/matches`}
            >
              {tr("Open fixtures")}
            </Link>
          </div>
        )}
        {preview &&
          (preview.matches.length ? (
            <div className="form-stack">
              <p className="small muted" role="status">
                {tr(
                  "{count, plural, one {# match to create} other {# matches to create}}",
                  { count: preview.matches.length },
                )}
              </p>
              {Array.from(days, ([day, matches]) => (
                <section key={day} className={styles.previewDay}>
                  <h3>
                    <time dateTime={day}>{day}</time>
                  </h3>
                  <ol className="group-schedule-preview">
                    {matches.map((match) => (
                      <li key={match.position}>
                        <time dateTime={match.scheduledAt}>
                          {localDateTime(
                            match.scheduledAt,
                            preview.timeZone,
                          ).slice(11)}
                        </time>
                        <span>{match.group}</span>
                        <strong>
                          {teamNames.get(match.homeTeamId)} ·{" "}
                          {teamNames.get(match.awayTeamId)}
                        </strong>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          ) : (
            <p className="small muted" role="status">
              {tr("All group pairings already have fixtures.")}
            </p>
          ))}
      </div>
    </section>
  );
}
