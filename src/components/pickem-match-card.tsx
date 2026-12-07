"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import { formatDate } from "@/lib/editions";
import {
  legalPickemScore,
  type PickemOutcome,
  type PickemScore,
} from "@/lib/pickem-model";
import { pickemStatusText, pickemVoidText } from "@/lib/pickem-labels";
import type { PickemFixture, PickemSaved } from "@/lib/pickem-types";
import { MarqueeText } from "./marquee-text";
import { TeamAvatar } from "./team-avatar";
import { PickemNamedPredictions } from "./pickem-named-predictions";
import { publicMatchHref } from "@/lib/public-url-aliases";
import { PickemOfficialScore } from "./pickem-official-score";
import styles from "./pickem.module.css";

type ScoreSelection = { homeWins: number; awayWins: number | null } | null;

function ScoreFields({
  card,
  outcome,
  score,
  disabled,
  onChange,
}: {
  card: PickemFixture;
  outcome: PickemOutcome;
  score: ScoreSelection;
  disabled: boolean;
  onChange: (score: ScoreSelection) => void;
}) {
  const tr = useAppTranslations();
  const rules = card.scoreRules!;
  const winningScore =
    rules.series.type === "first_to" ? rules.series.wins : null;
  const fixedHome = outcome === "home" ? winningScore : null;
  const fixedAway = outcome === "away" ? winningScore : null;
  const home = fixedHome ?? score?.homeWins ?? null;
  const away = fixedAway ?? score?.awayWins ?? null;
  const max =
    rules.series.type === "first_to" ? rules.series.wins : rules.series.count;
  const range = Array.from({ length: max + 1 }, (_, n) => n);
  const awayFor = (homeWins: number) =>
    range.filter((awayWins) =>
      legalPickemScore(rules, outcome, { homeWins, awayWins }),
    );
  const availableHome =
    fixedHome === null
      ? range.filter((homeWins) => awayFor(homeWins).length > 0)
      : [fixedHome];
  const availableAway =
    fixedAway !== null ? [fixedAway] : home === null ? [] : awayFor(home);

  return (
    <div className={styles.scoreBox}>
      <fieldset className={styles.scoreFields} disabled={disabled}>
        <legend>{tr("Predict the score (optional)")}</legend>
        <label>
          <span className={styles.scoreTeam}>{card.home.name}</span>
          <select
            value={home ?? ""}
            disabled={fixedHome !== null}
            onChange={(event) => {
              const chosen =
                event.target.value === "" ? null : Number(event.target.value);
              onChange(
                chosen === null
                  ? null
                  : {
                      homeWins: chosen,
                      awayWins:
                        away != null && awayFor(chosen).includes(away)
                          ? away
                          : null,
                    },
              );
            }}
          >
            {fixedHome === null && (
              <option value="">{tr("Select map wins")}</option>
            )}
            {availableHome.map((wins) => (
              <option key={wins} value={wins}>
                {wins}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={styles.scoreTeam}>{card.away.name}</span>
          <select
            value={away ?? ""}
            disabled={fixedAway !== null || home === null}
            onChange={(event) => {
              if (home === null) return;
              const value = event.target.value;
              onChange({
                homeWins: home,
                awayWins: value === "" ? null : Number(value),
              });
            }}
          >
            {fixedAway === null && (
              <option value="">{tr("Select map wins")}</option>
            )}
            {availableAway.map((wins) => (
              <option key={wins} value={wins}>
                {wins}
              </option>
            ))}
          </select>
        </label>
        <small>{tr("An exact score earns 1 extra point.")}</small>
      </fieldset>
    </div>
  );
}

function distributionPercent(counts: number[]) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) return counts;
  const exact = counts.map((count) => (100 * count) / total);
  const percentages = exact.map(Math.floor);
  const remainder = 100 - percentages.reduce((sum, n) => sum + n, 0);
  exact
    .map((n, i) => ({ i, fraction: n - percentages[i] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach(({ i }) => {
      percentages[i]++;
    });
  return percentages;
}

export function PickemMatchCard({
  card,
  slug,
  matchHref = publicMatchHref(slug, card.fixtureId),
  userId,
  signedIn,
  serverNow,
  inspecting = false,
  pulsing = false,
  inspectPanelId,
  onInspectNamed,
  inspectButtonRef,
  cardRef,
}: {
  card: PickemFixture;
  slug: string;
  matchHref?: string;
  userId: number | null;
  signedIn: boolean;
  serverNow: string;
  inspecting?: boolean;
  pulsing?: boolean;
  inspectPanelId?: string;
  onInspectNamed?: () => void;
  inspectButtonRef?: (node: HTMLButtonElement | null) => void;
  cardRef?: (node: HTMLElement | null) => void;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const disclosureId = useId();
  const [saved, setSaved] = useState(card.mine);
  const [outcome, setOutcome] = useState<PickemOutcome | null>(
    card.mine?.outcomeKey ?? null,
  );
  const [selection, setSelection] = useState<ScoreSelection>(
    card.mine?.score ?? null,
  );
  const score: PickemScore | null =
    selection?.awayWins != null
      ? { homeWins: selection.homeWins, awayWins: selection.awayWins }
      : null;
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const requestKey = useRef<{ body: string; value: string } | null>(null);
  const deadline = Date.parse(card.closesAt);
  const name = (key: PickemOutcome) =>
    key === "draw" ? tr("Draw") : card[key].name || tr("To be announced");
  const editable = card.status === "open" && signedIn && !checking;
  const stored =
    card.mine && (!saved || card.mine.version > saved.version)
      ? card.mine
      : saved;
  const changed =
    outcome !== (stored?.outcomeKey ?? null) ||
    JSON.stringify(score) !== JSON.stringify(stored?.score ?? null);
  const savedMessage =
    stored &&
    `${name(stored.outcomeKey)}${stored.score ? ` · ${stored.score.homeWins} : ${stored.score.awayWins}` : ""}`;
  const percentages = distributionPercent(
    card.distribution?.map(({ count }) => count) ?? [],
  );
  const draftKey =
    userId === null ? null : `pickem:${userId}:${slug}:${card.windowId}`;

  useEffect(() => {
    if (card.status !== "open") return;
    const delay = Math.max(deadline - Date.parse(serverNow), 0) + 100;
    const checkAt = performance.now() + delay;
    let timeout: number;
    function schedule(remaining: number) {
      timeout = window.setTimeout(
        () => {
          const left = Math.ceil(checkAt - performance.now());
          if (left > 0) {
            schedule(left);
            return;
          }
          setChecking(true);
          router.refresh();
        },
        Math.min(remaining, 2_147_483_647),
      );
    }
    schedule(delay);
    return () => window.clearTimeout(timeout);
  }, [card.status, deadline, router, serverNow]);

  useEffect(() => {
    if (!draftKey || card.status !== "open") return;
    const handle = window.setTimeout(() => {
      try {
        const raw = window.sessionStorage.getItem(draftKey);
        if (!raw) return;
        window.sessionStorage.removeItem(draftKey);
        const draft = JSON.parse(raw) as {
          outcome: PickemOutcome;
          score: PickemScore | null;
        };
        if (card.outcomes.includes(draft.outcome)) {
          setOutcome(draft.outcome);
          setSelection(draft.score);
        }
      } catch {
        // An unavailable storage device does not prevent normal picking.
      }
    }, 0);
    return () => window.clearTimeout(handle);
  }, [card.outcomes, card.status, draftKey]);

  async function submit() {
    if (!editable || !outcome || !changed || sending) return;
    setSending(true);
    setProblem("");
    setNotice("");
    const body = JSON.stringify({
      windowId: card.windowId,
      outcomeKey: outcome,
      publishAfterMatch: true,
      score: score && { homeWins: score.homeWins, awayWins: score.awayWins },
      expectedVersion: stored?.version ?? null,
    });
    if (requestKey.current?.body !== body)
      requestKey.current = { body, value: crypto.randomUUID() };
    try {
      const response = await fetch(
        `/api/tournaments/${slug}/pickem/fixtures/${card.fixtureId}/pick`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": requestKey.current.value,
          },
          body,
        },
      );
      const data = (await response.json()) as {
        saved?: PickemSaved;
        current?: PickemSaved | null;
        code?: string;
      };
      if (response.ok && data.saved) {
        setSaved(data.saved);
        setNotice(tr("Prediction saved."));
        requestKey.current = null;
        router.refresh();
      } else if (response.status === 401) {
        if (draftKey) {
          try {
            window.sessionStorage.setItem(
              draftKey,
              JSON.stringify({ outcome, score }),
            );
          } catch {}
        }
        setProblem(tr("Your sign-in has expired."));
      } else if (response.status === 409 && data.code === "version_conflict") {
        if (data.current !== undefined) setSaved(data.current);
        requestKey.current = null;
        setProblem(tr("Your saved prediction changed. Review and save again."));
        router.refresh();
      } else if (response.status === 409 || response.status === 404) {
        setChecking(true);
        setProblem(
          tr("This prediction could not be saved. The match has changed."),
        );
        router.refresh();
      } else {
        setProblem(tr("Could not save the prediction. Try again."));
      }
    } catch {
      setProblem(tr("Could not save the prediction. Try again."));
    } finally {
      setSending(false);
    }
  }

  const groupTag =
    card.group &&
    !card.label
      .trim()
      .toLocaleLowerCase()
      .startsWith(card.group.name.trim().toLocaleLowerCase())
      ? card.group.name.trim()
      : null;

  return (
    <article
      ref={cardRef}
      className={styles.card}
      data-group-tone={card.group?.tone}
      data-status={card.status}
      data-picked={stored ? "true" : undefined}
      data-inspecting={inspecting ? "true" : undefined}
      data-pulse={pulsing ? "true" : undefined}
      aria-label={`${card.roundName} · ${card.label}`}
    >
      <header className={styles.cardHeader}>
        <div className={styles.cardTitle}>
          {card.group && <span className="group-swatch" aria-hidden="true" />}
          {groupTag && <span className="match-group-tag">{groupTag}</span>}
          <Link
            className={styles.matchLink}
            href={matchHref}
          >
            <span className={styles.matchLabel}>{card.label}</span>
            <span className={styles.roundTag}>{card.roundName}</span>
          </Link>
        </div>
        <span className={styles.status} data-status={card.status}>
          {pickemStatusText(tr, card.status)}
        </span>
      </header>
      <div className={styles.cardBody}>
        <div className={styles.cardMeta}>
          <div className={styles.times}>
            {card.scheduledAt && (
              <span className={styles.timeItem}>
                <span className={styles.timeLabel}>{tr("Starts")}</span>
                <time dateTime={card.scheduledAt}>
                  {formatDate(card.scheduledAt, card.timeZone, tr.locale)}
                </time>
              </span>
            )}
            <span className={styles.timeItem} data-deadline="true">
              <span className={styles.timeLabel}>{tr("Pick deadline")}</span>
              <time dateTime={card.closesAt}>
                {formatDate(card.closesAt, card.timeZone, tr.locale)}
              </time>
            </span>
          </div>
          {card.predictionCount !== null && (
            <span className={styles.predictionCount}>
              {tr(
                "{count, plural, one {# person has predicted} other {# people have predicted}}",
                {
                  count: card.predictionCount,
                },
              )}
            </span>
          )}
        </div>
        {card.status === "open" && signedIn ? (
          <>
            <fieldset
              className={styles.choices}
              disabled={!editable || sending}
            >
              <legend className={styles.sr}>
                {tr("Choose a match result")}
              </legend>
              {card.outcomes.map((key) => (
                <label
                  key={key}
                  className={styles.choice}
                  data-selected={key === outcome}
                  data-draw={key === "draw" ? "true" : undefined}
                >
                  <input
                    type="radio"
                    name={card.windowId}
                    checked={key === outcome}
                    onChange={() => {
                      setOutcome(key);
                      setSelection(null);
                      setNotice("");
                    }}
                  />
                  {key !== "draw" && <TeamAvatar team={card[key]} />}
                  <MarqueeText className={styles.choiceName} text={name(key)} />
                </label>
              ))}
            </fieldset>
            {outcome && card.scoreRules && (
              <ScoreFields
                card={card}
                score={selection}
                outcome={outcome}
                disabled={!editable || sending}
                onChange={setSelection}
              />
            )}
            <p className={styles.disclosure} id={disclosureId}>
              {tr(
                "After the match ends, anyone can see your osu! name, pick and optional score.",
              )}
            </p>
          </>
        ) : card.distribution?.some((entry) => entry.count) ? (
          <div className={styles.distribution}>
            {card.distribution.map(({ outcomeKey, count }, i) => {
              const isWinner = card.result?.outcomeKey === outcomeKey;
              const isMine = stored?.outcomeKey === outcomeKey;
              return (
                <div
                  key={outcomeKey}
                  className={styles.distRow}
                  data-winner={isWinner ? "true" : undefined}
                  data-mine={isMine ? "true" : undefined}
                >
                  <span className={styles.distLabel}>
                    {outcomeKey !== "draw" && (
                      <TeamAvatar team={card[outcomeKey]} />
                    )}
                    <strong>{name(outcomeKey)}</strong>
                  </span>
                  <span className={styles.distValue}>
                    <strong>{percentages[i]}%</strong>
                    <small>{count}</small>
                  </span>
                  <progress
                    value={percentages[i]}
                    max={100}
                    aria-hidden="true"
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className={styles.matchupPreview}>
            <div className={styles.previewTeams}>
              <div className={styles.previewTeam}>
                <TeamAvatar team={card.home} />
                <MarqueeText
                  className={styles.choiceName}
                  text={card.home.name || tr("To be announced")}
                />
              </div>
              <span className={styles.vsBadge} aria-hidden="true">
                VS
              </span>
              <div className={styles.previewTeam}>
                <TeamAvatar team={card.away} />
                <MarqueeText
                  className={styles.choiceName}
                  text={card.away.name || tr("To be announced")}
                />
              </div>
            </div>
          </div>
        )}
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}{" "}
            {problem === tr("Your sign-in has expired.") && (
              <Link
                href={`/auth/osu?pickem_return=/tournaments/${slug}/pickem`}
              >
                {tr("Sign in with osu!")}
              </Link>
            )}
          </p>
        )}
        {card.distribution &&
          (onInspectNamed ? (
            <button
              ref={inspectButtonRef}
              type="button"
              className={styles.namedTrigger}
              aria-pressed={inspecting}
              aria-controls={inspecting ? inspectPanelId : undefined}
              onClick={onInspectNamed}
            >
              <span>
                {inspecting
                  ? tr("Viewing named predictions")
                  : tr("View named predictions")}
              </span>
              <span className={styles.namedTriggerMeta} aria-hidden="true">
                {card.predictionCount !== null && (
                  <span>{card.predictionCount}</span>
                )}
                <span>{inspecting ? "×" : "→"}</span>
              </span>
            </button>
          ) : (
            <PickemNamedPredictions
              key={card.windowId}
              slug={slug}
              card={card}
            />
          ))}
      </div>
      {card.status === "open" && signedIn && (
        <footer className={styles.cardFooter}>
          <div className={styles.footerStatus} role="status" aria-live="polite">
            {stored && (
              <span className={styles.savedChip}>
                <span>{tr("Your prediction")}</span>
                <strong>{savedMessage}</strong>
              </span>
            )}
            {checking && (
              <span className={styles.muted}>
                {tr("Checking the prediction deadline…")}
              </span>
            )}
            {notice && <span className={styles.sr}>{notice}</span>}
          </div>
          <button
            type="button"
            className={styles.saveButton}
            data-saved={stored && !changed ? "true" : undefined}
            aria-describedby={disclosureId}
            aria-busy={sending}
            aria-disabled={!outcome || !changed || sending || !editable}
            onClick={() => void submit()}
          >
            {sending
              ? tr("Saving…")
              : stored && !changed
                ? tr("Saved")
                : tr("Save prediction")}
          </button>
        </footer>
      )}
      {card.status !== "open" && (
        <footer className={styles.cardFooter}>
          <div className={styles.footerSummary}>
            {stored && (
              <div className={styles.summaryRow}>
                <span>{tr("Your prediction")}</span>
                <strong>{savedMessage}</strong>
              </div>
            )}
            {card.result && (
              <div className={styles.resultSummary}>
                <span>{tr("Official result")}</span>
                <PickemOfficialScore card={card} tr={tr} />
              </div>
            )}
            {card.status !== "void" && !card.distribution && (
              <span className={styles.muted}>
                {tr("Predictions are revealed after the match ends.")}
              </span>
            )}
            {card.status === "void" && (
              <span className={styles.muted}>
                {pickemVoidText(tr, card.voidReason)}
              </span>
            )}
          </div>
          {card.points && (
            <strong
              className={styles.pointsBadge}
              data-positive={card.points.points > 0 ? "true" : undefined}
              title={tr(
                "Result points: {outcome}. Exact score bonus: {score}.",
                {
                  outcome: card.points.outcomePoints,
                  score: card.points.scorePoints,
                },
              )}
            >
              +{card.points.points} {tr("Points")}
            </strong>
          )}
        </footer>
      )}
    </article>
  );
}
