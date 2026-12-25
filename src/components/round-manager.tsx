"use client";
import controls from "./compact-controls.module.css";
import Link from "next/link";
import {
  competitionStages,
  competitionStageLabel,
  exhibitionNotice,
  type CompetitionStageKind,
} from "@/lib/competition-stage";
import { RoundRules } from "./competition-settings";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { ReadOnlyFields, StaffReadOnlyContext } from "./staff-read-only";
import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { RefereeKeyRulesTemplate } from "@/lib/referee-key-rules-model";
import { WorkspaceTabs } from "./workspace-tabs";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./round-manager.module.css";
import { RoundKeyRulesEditor } from "./round-key-rules-editor";
import { RoundRefereePolicy } from "./round-referee-policy";
type Round = MappoolWorkspace["rounds"][number];

function RoundForm({
  url,
  stage,
  round,
  nextPosition,
  onSuccess,
  onError,
}: {
  url: string;
  stage: string;
  round?: Round;
  nextPosition: number;
  onSuccess: () => void;
  onError: (message: string) => void;
}) {
  const tr = useAppTranslations();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [name, setName] = useState(round?.name ?? "");
  const [position, setPosition] = useState(
    String(round?.position ?? nextPosition),
  );
  const label = round ? tr("Save round") : tr("Create round");
  return (
    <ReadOnlyFields>
      <div className={`${styles.basicRow} ${controls.fields}`}>
        <label className="field">
          <span>{tr("Round name")}</span>
          <input
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            placeholder={tr("Approved round label")}
          />
        </label>
        <label className="field">
          <span>{tr("Round order")}</span>
          <input
            type="number"
            min={1}
            max={999}
            value={position}
            onChange={(event) => setPosition(event.target.value)}
          />
        </label>
        <div className={styles.basicSubmit}>
          <ConfirmMutation
            loadingFeedback="button"
            className={controls.primary}
            label={label}
            title={label}
            requireConfirmation={false}
            canConfirm={
              Boolean(name.trim()) &&
              Number.isInteger(Number(position)) &&
              Number(position) >= 1 &&
              Number(position) <= 999
            }
            url={url}
            onSuccess={() => {
              // A completed save must not close an editor opened after this one.
              if (active.current) onSuccess();
            }}
            onError={onError}
            payload={
              round
                ? {
                    action: "round_edit",
                    roundId: round.id,
                    expectedVersion: round.version,
                    name,
                    position: Number(position),
                    confirmed: true,
                  }
                : {
                    action: "round_create",
                    stage,
                    name,
                    position: Number(position),
                    confirmed: true,
                  }
            }
          />
        </div>
      </div>
    </ReadOnlyFields>
  );
}

export function RoundManager({
  slug,
  rounds: allRounds,
  initialStage,
  initialRoundId,
  refereeData,
  competitionData,
  refereeTemplate = "standard",
  canManageRefereePolicy = false,
}: {
  slug: string;
  rounds: MappoolWorkspace["rounds"];
  initialStage: CompetitionStageKind;
  initialRoundId?: string;
  refereeData?: Pick<
    MappoolWorkspace,
    "refereeRules" | "keyRules" | "keyRulesTemplate" | "pools" | "entries"
  >;
  refereeTemplate?: "standard" | "split-v1";
  competitionData?: FixtureWorkspace;
  canManageRefereePolicy?: boolean;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const [stage, setStage] = useState<string>(initialStage);
  const [editing, setEditing] = useState<string | null>(initialRoundId ?? null);
  const [feedback, setFeedback] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [savedTemplate, setSavedTemplate] = useState<{
    slug: string;
    template: RefereeKeyRulesTemplate;
  }>();
  const workspaceTemplate = refereeData?.keyRulesTemplate;
  const organizerTemplate =
    savedTemplate?.slug === slug &&
    savedTemplate.template.revision > (workspaceTemplate?.revision ?? -1)
      ? savedTemplate.template
      : workspaceTemplate;
  function handleTemplateSaved(template: RefereeKeyRulesTemplate) {
    setSavedTemplate((current) =>
      current?.slug === slug && current.template.revision > template.revision
        ? current
        : { slug, template },
    );
  }
  const rounds = allRounds.filter((round) => round.stage === stage);
  const url = `/api/admin/tournaments/${slug}/mappools`;
  function closeEditor() {
    const trigger =
      editing === "new" ? `${id}-create` : `${id}-${editing}-edit`;
    setEditing(null);
    requestAnimationFrame(() => document.getElementById(trigger)?.focus());
  }
  const failed = (message: string) => setFeedback({ message, error: true });

  const competitionByRound = new Map(
    (competitionData?.rounds ?? []).map((entry) => [entry.round.id, entry]),
  );
  const refereeRuleByRound = new Map(
    (refereeData?.refereeRules ?? []).map((rule) => [rule.roundId, rule]),
  );
  const keyRulesByRound = new Map(
    (refereeData?.keyRules ?? []).map((entry) => [entry.roundId, entry]),
  );
  const poolsByRound = new Map<string, number>();
  const mapsByRound = new Map<string, number>();
  if (refereeData) {
    const poolRound = new Map<string, string>();
    for (const pool of refereeData.pools) {
      if (!pool.roundId) continue;
      poolRound.set(pool.id, pool.roundId);
      poolsByRound.set(pool.roundId, (poolsByRound.get(pool.roundId) ?? 0) + 1);
    }
    for (const entry of refereeData.entries) {
      const roundId = poolRound.get(entry.poolId);
      if (!roundId) continue;
      mapsByRound.set(roundId, (mapsByRound.get(roundId) ?? 0) + 1);
    }
  }

  const totalRounds = allRounds.length;
  const scoringConfigured = allRounds.filter(
    (round) => competitionByRound.get(round.id)?.round.scoringRules,
  ).length;
  const refereeSavedCount = allRounds.filter(
    (round) => refereeRuleByRound.get(round.id)?.policy,
  ).length;
  const totalPools = refereeData?.pools.length ?? 0;
  const totalMaps = refereeData?.entries.length ?? 0;

  return (
    <div className={`${styles.manager} round-manager`}>
      {totalRounds > 0 && (
        <div className={styles.summaryStrip}>
          <div className={styles.metricTile}>
            <span className={styles.metricLabel}>{tr("Total rounds")}</span>
            <span className={styles.metricValue}>
              {totalRounds}
              <span className={styles.metricSub}>
                {tr("{count} stages", { count: competitionStages.length })}
              </span>
            </span>
          </div>
          {competitionData && (
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>{tr("Scoring rules")}</span>
              <span className={styles.metricValue}>
                {scoringConfigured}
                {" / "}
                {totalRounds}
                <span
                  className={styles.metricSub}
                  data-tone={scoringConfigured === totalRounds ? "ok" : "warn"}
                >
                  {scoringConfigured === totalRounds
                    ? tr("All confirmed")
                    : tr("{count} remaining", {
                        count: totalRounds - scoringConfigured,
                      })}
                </span>
              </span>
            </div>
          )}
          {canManageRefereePolicy && refereeData?.refereeRules && (
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>{tr("Referee policy")}</span>
              <span className={styles.metricValue}>
                {refereeSavedCount}
                {" / "}
                {totalRounds}
                <span
                  className={styles.metricSub}
                  data-tone={refereeSavedCount === totalRounds ? "ok" : "warn"}
                >
                  {refereeSavedCount === totalRounds
                    ? tr("All saved")
                    : tr("{count} remaining", {
                        count: totalRounds - refereeSavedCount,
                      })}
                </span>
              </span>
            </div>
          )}
          {refereeData && (
            <div className={styles.metricTile}>
              <span className={styles.metricLabel}>
                {tr("Linked mappools")}
              </span>
              <span className={styles.metricValue}>
                {totalPools}
                <span className={styles.metricSub}>
                  {tr("{count, plural, one {# map} other {# maps}}", {
                    count: totalMaps,
                  })}
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      <div className={styles.stageToolbar}>
        <WorkspaceTabs
          id={`${id}-stage`}
          label={tr("Competition stage")}
          appearance="line"
          value={stage}
          items={competitionStages.map((value) => ({
            value,
            label: competitionStageLabel(value),
          }))}
          onChange={(value) => {
            setStage(value);
            setEditing(null);
            setFeedback(null);
          }}
        />
        <button
          type="button"
          className={styles.createBtn}
          id={`${id}-create`}
          aria-expanded={editing === "new"}
          aria-controls={editing === "new" ? `${id}-new` : undefined}
          onClick={() => {
            setEditing(editing === "new" ? null : "new");
            setFeedback(null);
          }}
        >
          {tr("+ New round")}
        </button>
      </div>
      {feedback && (
        <p
          className={`notice${feedback.error ? " error-text" : ""}`}
          role={feedback.error ? "alert" : "status"}
        >
          {tr(feedback.message)}
        </p>
      )}
      <div
        role="tabpanel"
        id={`${id}-stage-panel`}
        aria-labelledby={`${id}-stage-${stage}`}
        tabIndex={0}
        className={styles.stagePanel}
      >
        {stage === "exhibition" && (
          <p className={`notice ${styles.exhibitionNotice}`}>
            {tr(exhibitionNotice)}
          </p>
        )}
        {editing === "new" && (
          <section
            className={styles.createCard}
            id={`${id}-new`}
            aria-label={tr("Create a round")}
          >
            <div className={styles.createCardHead}>
              <h2>{tr("Create a round")}</h2>
              <button
                type="button"
                className={`secondary ${styles.compactBtn}`}
                onClick={closeEditor}
              >
                {tr("Cancel")}
              </button>
            </div>
            <div className={styles.createCardBody}>
              <RoundForm
                url={url}
                stage={stage}
                nextPosition={
                  Math.max(0, ...rounds.map((round) => round.position)) + 1
                }
                onError={failed}
                onSuccess={() => {
                  closeEditor();
                  setFeedback({ message: tr("Round saved."), error: false });
                }}
              />
            </div>
          </section>
        )}
        {rounds.length ? (
          <ul className={styles.list} aria-label={tr("Rounds")}>
            {rounds.map((round) => {
              const isOpen = editing === round.id;
              const compEntry = competitionByRound.get(round.id);
              const refRule = refereeRuleByRound.get(round.id);
              const keyRule = keyRulesByRound.get(round.id) ?? {
                roundId: round.id,
                revision: 0,
                items: [],
              };
              const scoring = compEntry?.round.scoringRules;
              const standings = compEntry?.round.standingsRules;
              const bo =
                scoring?.series.type === "first_to"
                  ? scoring.series.wins * 2 - 1
                  : null;
              const poolCount = poolsByRound.get(round.id) ?? 0;
              const mapCount = mapsByRound.get(round.id) ?? 0;
              return (
                <li
                  key={round.id}
                  className={styles.roundCard}
                  data-editing={isOpen ? "true" : undefined}
                >
                  <div className={styles.roundCardHead}>
                    <div className={styles.roundIdentity}>
                      <span
                        className={styles.orderBadge}
                        title={`${tr("Round order")}: ${round.position}`}
                      >
                        {"#"}
                        {round.position}
                      </span>
                      <div className={styles.roundTitleStack}>
                        <h2>{round.name}</h2>
                        <div className={styles.metaChips}>
                          <span className={styles.chip}>
                            {tr("Round order")}
                            {": "}
                            {round.position}
                          </span>
                          {compEntry &&
                            (scoring ? (
                              <span className={styles.chip} data-tone="accent">
                                {bo ? `BO${bo}` : tr("Scoring rules")}
                                {scoring.playersPerTeam
                                  ? ` · ${scoring.playersPerTeam}v${scoring.playersPerTeam}`
                                  : ""}
                                {scoring.scoringType === "scorev2"
                                  ? " · Score v2"
                                  : scoring.scoringType === "score"
                                    ? " · Score"
                                    : ""}
                              </span>
                            ) : (
                              <span className={styles.chip} data-tone="warn">
                                {tr("Scoring rules not set")}
                              </span>
                            ))}
                          {stage === "group" &&
                            standings &&
                            standings.winPoints !== null && (
                              <span className={styles.chip}>
                                {tr("Win +{win} / Loss {loss}", {
                                  win: standings.winPoints,
                                  loss: standings.lossPoints ?? 0,
                                })}
                              </span>
                            )}
                          {canManageRefereePolicy &&
                            refRule &&
                            (refRule.policy ? (
                              <span className={styles.chip} data-tone="ok">
                                {tr("Referee policy")}
                                {` v${refRule.revision}`}
                              </span>
                            ) : (
                              <span className={styles.chip} data-tone="warn">
                                {tr("Referee policy draft")}
                              </span>
                            ))}
                          {canManageRefereePolicy &&
                            refereeData &&
                            (keyRule.revision > 0 && keyRule.items.length > 0 ? (
                              <span className={styles.chip} data-tone="ok">
                                {tr("Key rules · {count}", {
                                  count: keyRule.items.length,
                                })}
                              </span>
                            ) : (
                              <span className={styles.chip}>
                                {tr("Key rules not set")}
                              </span>
                            ))}
                          {refereeData && (
                            <span className={styles.chip}>
                              {tr("{pools} pools · {maps} maps", {
                                pools: poolCount,
                                maps: mapCount,
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className={`actions ${styles.roundActions}`}>
                      <button
                        type="button"
                        className={`secondary ${styles.compactBtn}`}
                        data-active={isOpen ? "true" : undefined}
                        id={`${id}-${round.id}-edit`}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? `${id}-${round.id}` : undefined}
                        onClick={() => {
                          setEditing(isOpen ? null : round.id);
                          setFeedback(null);
                        }}
                      >
                        {tr("Edit round")}
                      </button>
                      <ConfirmMutation
                        destructive
                        loadingFeedback="button"
                        label={tr("Delete round")}
                        confirmLabel={tr("Delete round")}
                        className={`secondary destructive-action ${styles.compactBtn}`}
                        title={tr("Delete round “{name}”?", {
                          name: round.name,
                        })}
                        description={tr(
                          "Only an empty round without mappools, fixtures or protected competition history can be deleted. This cannot be undone; audit history is retained.",
                        )}
                        url={url}
                        payload={{
                          action: "round_delete",
                          roundId: round.id,
                          expectedVersion: round.version,
                          confirmed: true,
                        }}
                        onError={failed}
                        onSuccess={() => {
                          setEditing(null);
                          setFeedback({
                            message: tr("Round deleted."),
                            error: false,
                          });
                          requestAnimationFrame(() =>
                            document.getElementById(`${id}-create`)?.focus(),
                          );
                        }}
                      />
                    </div>
                  </div>
                  {isOpen && (
                    <section
                      className={styles.editor}
                      id={`${id}-${round.id}`}
                      aria-label={tr("Edit selected round")}
                    >
                      <div className={styles.editorNav}>
                        <div className={styles.jumpPills}>
                          <a
                            className={styles.jumpPill}
                            href={`#${id}-${round.id}-basic`}
                          >
                            <span
                              className={styles.jumpDot}
                              data-tone="ok"
                              aria-hidden="true"
                            />
                            {tr("Basic details")}
                          </a>
                          {compEntry && (
                            <a className={styles.jumpPill} href="#competition">
                              <span
                                className={styles.jumpDot}
                                data-tone={scoring ? "ok" : "warn"}
                                aria-hidden="true"
                              />
                              {tr("Competition configuration")}
                            </a>
                          )}
                          {canManageRefereePolicy && refRule && (
                            <a
                              className={styles.jumpPill}
                              href={`#${id}-${round.id}-referee`}
                            >
                              <span
                                className={styles.jumpDot}
                                data-tone={refRule.policy ? "ok" : "warn"}
                                aria-hidden="true"
                              />
                              {tr("Referee policy")}
                            </a>
                          )}
                          {canManageRefereePolicy && refereeData && (
                            <a
                              className={styles.jumpPill}
                              href={`#${id}-${round.id}-key-rules`}
                            >
                              <span
                                className={styles.jumpDot}
                                data-tone={
                                  keyRule.revision > 0 &&
                                  keyRule.items.length > 0
                                    ? "ok"
                                    : undefined
                                }
                                aria-hidden="true"
                              />
                              {tr("Key rules")}
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          className={`secondary ${styles.compactBtn}`}
                          onClick={closeEditor}
                        >
                          {tr("Cancel")}
                        </button>
                      </div>

                      <section
                        className={styles.subCard}
                        id={`${id}-${round.id}-basic`}
                      >
                        <div className={styles.subCardHead}>
                          <h3>{tr("Edit selected round")}</h3>
                        </div>
                        <div className={styles.subCardBody}>
                          <RoundForm
                            key={`${round.id}-${round.version}`}
                            url={url}
                            round={round}
                            stage={stage}
                            nextPosition={round.position}
                            onError={failed}
                            onSuccess={() => {
                              closeEditor();
                              setFeedback({
                                message: tr("Round saved."),
                                error: false,
                              });
                            }}
                          />
                        </div>
                      </section>

                      {compEntry && (
                        <section id="competition" className={styles.subCard}>
                          <div className={styles.subCardHead}>
                            <h3>{tr("Competition configuration")}</h3>
                            {stage === "group" && (
                              <Link
                                className={`button secondary ${styles.groupLink}`}
                                href={`/admin/tournaments/${slug}/teams#groups`}
                              >
                                {tr("Configure groups in team management")}
                              </Link>
                            )}
                          </div>
                          <div className={styles.subCardBody}>
                            <StaffReadOnlyContext
                              value={!competitionData?.canManage}
                            >
                              <RoundRules
                                key={`rules-${round.id}-${round.version}`}
                                slug={slug}
                                refereePolicyRevision={refRule?.revision}
                                entry={compEntry}
                              />
                            </StaffReadOnlyContext>
                          </div>
                        </section>
                      )}

                      {canManageRefereePolicy && refRule && (
                        <section
                          id={`${id}-${round.id}-referee`}
                          className={styles.subCard}
                        >
                          <div className={styles.subCardHead}>
                            <h3>{tr("Referee policy")}</h3>
                            <span
                              className={styles.chip}
                              data-tone={refRule.policy ? "ok" : "warn"}
                            >
                              {refRule.policy
                                ? `${tr("Saved")} · v${refRule.revision}`
                                : tr("Referee policy draft")}
                            </span>
                          </div>
                          <div className={styles.subCardBody}>
                            <RoundRefereePolicy
                              key={`${round.id}-${round.version}-${refRule.revision}-${refRule.pending?.digest ?? ""}`}
                              slug={slug}
                              roundVersion={round.version}
                              refereeTemplate={refereeTemplate}
                              rule={refRule}
                              maps={(refereeData?.entries ?? [])
                                .filter((entry) =>
                                  (refereeData?.pools ?? []).some(
                                    (pool) =>
                                      pool.id === entry.poolId &&
                                      pool.roundId === round.id,
                                  ),
                                )
                                .map(
                                  ({ id, beatmapId, category, position, poolId }) => ({
                                    poolName: refereeData?.pools.find((pool) => pool.id === poolId)?.name,
                                    id,
                                    beatmapId,
                                    category,
                                    position,
                                  }),
                                )}
                            />
                          </div>
                        </section>
                      )}
                      {canManageRefereePolicy && refereeData && (
                        <section
                          id={`${id}-${round.id}-key-rules`}
                          className={styles.subCard}
                        >
                          <div className={styles.subCardHead}>
                            <h3>{tr("Key rules")}</h3>
                            <span
                              className={styles.chip}
                              data-tone={
                                keyRule.revision > 0 && keyRule.items.length > 0
                                  ? "ok"
                                  : undefined
                              }
                            >
                              {keyRule.revision > 0
                                ? `${tr("Saved")} · v${keyRule.revision} · ${tr("{count} items", { count: keyRule.items.length })}`
                                : tr("Key rules not set")}
                            </span>
                          </div>
                          <div className={styles.subCardBody}>
                            <RoundKeyRulesEditor
                              key={`${round.id}-key-rules-${keyRule.revision}`}
                              slug={slug}
                              initial={keyRule}
                              template={organizerTemplate}
                              onTemplateSaved={handleTemplateSaved}
                            />
                          </div>
                        </section>
                      )}
                    </section>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.emptyState}>
            <p className="muted">{tr("No rounds in this stage.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
