"use client";
import { refereeMessage } from "@/i18n/referee";
import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  refereePolicySchema,
  type RefereePolicy,
  type RefereeMap,
} from "@/lib/referee-model";
import {
  refereeCountdownMaxSeconds,
  type RefereeCommandPolicy,
} from "@/lib/referee-commands";
import {
  defaultRefereeCommandValues,
  standardRefereeCategoryMods,
  twoBanRefereeSteps,
  type RefereeDefaults,
} from "@/lib/referee-defaults";
import { RefereeStepEditor } from "./referee-step-editor";
import stepStyles from "./referee-step-editor.module.css";
import styles from "./referee-policy-editor.module.css";
import type { ScoringRules } from "@/lib/competition-model";

export function RefereePolicyEditor({
  policy,
  defaults,
  maps,
  busy,
  onSave,
  series,
}: {
  policy: RefereePolicy | null;
  defaults?: RefereeDefaults | null;
  maps: RefereeMap[];
  busy: boolean;
  onSave: (policy: RefereePolicy) => Promise<void>;
  series: ScoringRules["series"] | null;
}) {
  const tr = useAppTranslations();
  const initialPolicy = policy ?? defaults?.policy;
  const initialCommands = policy ? policy.commands : defaults?.commands;
  const wins =
    series?.type === "first_to" ? series.wins : (defaults?.wins ?? 1);
  const [placement, setPlacement] = useState(
    defaults && !policy ? "split" : "",
  );
  const nextStepKey = useRef(initialPolicy?.steps.length ?? 0);
  const [steps, setSteps] = useState(() =>
    (initialPolicy?.steps ?? []).map((step, key) => ({ key, step })),
  );
  const initialBanRules = initialPolicy?.banCategoryRules;
  const [allowRepeatBan, setAllowRepeatBan] = useState(
    initialBanRules?.allowRepeats ?? true,
  );
  const [repeatExceptions, setRepeatExceptions] = useState(
    initialBanRules?.repeatExceptions ?? [],
  );
  const [roomSize, setRoomSize] = useState(
    String(initialCommands?.roomSize ?? defaultRefereeCommandValues.roomSize),
  );
  const standardMods = standardRefereeCategoryMods();
  const hasCustomMods = Boolean(
    initialCommands &&
    (!initialCommands.noFail ||
      Object.entries(initialCommands.categoryMods).some(([category, value]) => {
        const standard = standardMods[category];
        return (
          !standard ||
          value.freemod !== standard.freemod ||
          value.mods.length !== standard.mods.length ||
          value.mods.some((mod, index) => mod !== standard.mods[index])
        );
      })),
  );
  const [restoreStandard, setRestoreStandard] = useState(false);
  const keepSavedMods = hasCustomMods && !restoreStandard;
  const [durations, setDurations] = useState({
    banSeconds: initialCommands?.banSeconds?.toString() ?? "",
    pickSeconds: initialCommands?.pickSeconds?.toString() ?? "",
    prepareSeconds: initialCommands?.prepareSeconds?.toString() ?? "",
    startSeconds: initialCommands
      ? (initialCommands.startSeconds?.toString() ?? "")
      : String(defaultRefereeCommandValues.startSeconds),
  });
  const [maxReplays, setMaxReplays] = useState(
    policy?.maxReplaysPerMap?.toString() ?? "",
  );
  const [error, setError] = useState("");
  const categories = Array.from(
    new Set([
      ...Object.keys(initialCommands?.categoryMods ?? {}),
      ...maps.map((m) => m.category),
    ]),
  );
  function update(
    index: number,
    patch: Partial<RefereePolicy["steps"][number]>,
  ) {
    setSteps((rows) =>
      rows.map((row, i) =>
        i === index ? { ...row, step: { ...row.step, ...patch } } : row,
      ),
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const commands: RefereeCommandPolicy | null = roomSize
      ? {
          roomSize: Number(roomSize),
          noFail: keepSavedMods ? initialCommands!.noFail : true,
          categoryMods: {
            ...standardMods,
            ...(keepSavedMods ? initialCommands!.categoryMods : {}),
          },
          ...(Object.fromEntries(
            Object.entries(durations).map(([k, v]) => [
              k,
              v ? Number(v) : null,
            ]),
          ) as Pick<
            RefereeCommandPolicy,
            "banSeconds" | "pickSeconds" | "prepareSeconds" | "startSeconds"
          >),
        }
      : null;
    const parsed = refereePolicySchema.safeParse({
      steps: steps.map(({ step }) =>
        step.kind === "tb" && series?.type === "first_to"
          ? { ...step, tiedAt: wins - 1 }
          : step,
      ),
      commands,
      ...(initialBanRules || !allowRepeatBan
        ? {
            banCategoryRules: {
              allowRepeats: allowRepeatBan,
              repeatExceptions,
            },
          }
        : {}),
      ...(maxReplays === "" ? {} : { maxReplaysPerMap: Number(maxReplays) }),
    });
    if (!parsed.success) {
      setError(
        tr("Review the step order, tiebreak conditions and command settings."),
      );
      return;
    }
    await onSave(parsed.data);
  }
  const banStepCount = steps.filter(({ step }) => step.kind === "ban").length;
  const pickStepCount = steps.filter(({ step }) => step.kind === "pick").length;
  const tbStepCount = steps.filter(({ step }) => step.kind === "tb").length;
  const timerSummary = [
    durations.banSeconds,
    durations.pickSeconds,
    durations.prepareSeconds,
    durations.startSeconds,
  ]
    .filter(Boolean)
    .map((seconds) => `${seconds}s`)
    .join(" / ");

  return (
    <details className={styles.disclosure}>
      <summary className={styles.summary}>
        <span className={styles.summaryLeft}>
          <span className={styles.chevron} aria-hidden="true">
            ▸
          </span>
          <span className={styles.summaryTitle}>
            {tr("Configure round referee policy")}
          </span>
        </span>
        <span className={styles.summaryMeta}>
          {steps.length > 0 && (
            <span className={styles.metaPill}>
              {`Ban ${banStepCount} · Pick ${pickStepCount}${tbStepCount > 0 ? ` · TB ${tbStepCount}` : ""}`}
            </span>
          )}
          {timerSummary && (
            <span className={styles.metaPill}>{timerSummary}</span>
          )}
        </span>
      </summary>
      <form className={styles.form} onSubmit={submit}>
        <p className={styles.intro}>
          {tr(
            "These settings apply to every fixture in this round. Changes take effect only after saving; existing referee records remain protected.",
          )}
        </p>
        <fieldset
          disabled={busy}
          className={`staff-readonly-fields ${styles.fieldsetReset}`}
        >
          <section className={styles.sectionCard}>
            <div className={styles.sectionHead}>
              <h3 className={styles.sectionTitle}>
                {tr("Round command settings")}
              </h3>
              <span className={styles.rangeBadge}>
                1–{refereeCountdownMaxSeconds}s
              </span>
            </div>
            <div className={styles.grid2}>
              <label className="field">
                <span>{tr("Room size (separate from players per team)")}</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  required={Boolean(defaults && !policy)}
                  value={roomSize}
                  onChange={(e) => setRoomSize(e.target.value)}
                />
              </label>
              <label className="field">
                <span>{tr("Maximum replays per map")}</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step={1}
                  value={maxReplays}
                  onChange={(e) => setMaxReplays(e.target.value)}
                />
              </label>
            </div>
            <div className={styles.grid4}>
              {(
                [
                  "banSeconds",
                  "pickSeconds",
                  "prepareSeconds",
                  "startSeconds",
                ] as const
              ).map((key) => (
                <label className="field" key={key}>
                  <span>{refereeMessage(tr, key)}</span>
                  <input
                    type="number"
                    min={1}
                    max={refereeCountdownMaxSeconds}
                    value={durations[key]}
                    onChange={(e) =>
                      setDurations((d) => ({ ...d, [key]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
            {!keepSavedMods && (
              <p className={styles.modNote}>
                {tr("NF and standard category Mods are applied automatically.")}
              </p>
            )}
            {hasCustomMods && (
              <details className={styles.customMods}>
                <summary>{tr("Saved custom Mod settings")}</summary>
                <p className={styles.sectionHint}>
                  {tr(
                    "Existing custom Mod settings are preserved unless you restore the defaults.",
                  )}
                </p>
                <dl className="detail-list">
                  <div>
                    <dt>NF</dt>
                    <dd>{initialCommands!.noFail ? tr("Yes") : tr("No")}</dd>
                  </div>
                  {Object.entries(initialCommands!.categoryMods).map(
                    ([category, value]) => (
                      <div key={category}>
                        <dt>{category}</dt>
                        <dd>
                          {[
                            ...value.mods,
                            ...(value.freemod ? ["Freemod"] : []),
                          ].join(" ") || "None"}
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
                <label className={styles.radioCard}>
                  <input
                    type="checkbox"
                    checked={restoreStandard}
                    onChange={(event) =>
                      setRestoreStandard(event.target.checked)
                    }
                  />
                  <span>
                    {tr("Restore NF and standard category Mods on save")}
                  </span>
                </label>
              </details>
            )}
          </section>

          <section className={styles.sectionCard}>
            <fieldset className={styles.radioFieldset}>
              <legend className={styles.sectionTitle}>
                {tr("Repeated Mod Bans")}
              </legend>
              <div className={styles.radioGroup}>
                <label className={styles.radioCard}>
                  <input
                    type="radio"
                    name="repeat-ban-mode"
                    checked={allowRepeatBan}
                    onChange={() => {
                      setAllowRepeatBan(true);
                      setRepeatExceptions([]);
                    }}
                  />
                  <span>
                    {tr("Allow each team to Ban the same Mod more than once")}
                  </span>
                </label>
                <label className={styles.radioCard}>
                  <input
                    type="radio"
                    name="repeat-ban-mode"
                    checked={
                      !allowRepeatBan &&
                      repeatExceptions.length === 2 &&
                      repeatExceptions.includes("NM") &&
                      repeatExceptions.includes("FM")
                    }
                    onChange={() => {
                      setAllowRepeatBan(false);
                      setRepeatExceptions(["NM", "FM"]);
                    }}
                  />
                  <span>
                    {tr(
                      "Only NM and FM may be banned more than once by the same team",
                    )}
                  </span>
                </label>
                <label className={styles.radioCard}>
                  <input
                    type="radio"
                    name="repeat-ban-mode"
                    checked={!allowRepeatBan && !repeatExceptions.length}
                    onChange={() => {
                      setAllowRepeatBan(false);
                      setRepeatExceptions([]);
                    }}
                  />
                  <span>
                    {tr(
                      "Do not allow the same team to Ban a Mod more than once",
                    )}
                  </span>
                </label>
              </div>
              {!allowRepeatBan &&
                repeatExceptions.length > 0 &&
                !(
                  repeatExceptions.length === 2 &&
                  repeatExceptions.includes("NM") &&
                  repeatExceptions.includes("FM")
                ) && (
                  <fieldset className={styles.exceptionFieldset}>
                    <legend>
                      {tr("Allow repeated Bans for these categories")}
                    </legend>
                    <div className={stepStyles.choices}>
                      {(["NM", "HD", "HR", "DT", "FM"] as const).map(
                        (category) => (
                          <button
                            key={category}
                            type="button"
                            className="secondary"
                            aria-pressed={repeatExceptions.includes(category)}
                            onClick={() =>
                              setRepeatExceptions((previous) =>
                                previous.includes(category)
                                  ? previous.filter(
                                      (value) => value !== category,
                                    )
                                  : [...previous, category],
                              )
                            }
                          >
                            {category}
                          </button>
                        ),
                      )}
                    </div>
                  </fieldset>
                )}
            </fieldset>
          </section>

          <section className={styles.sectionCard}>
            <div className={styles.sequenceToolbar}>
              <div className={styles.sequenceHeadMeta}>
                <h3 className={styles.sectionTitle}>
                  {tr("Finite Ban / Pick sequence")}
                </h3>
                {steps.length > 0 && (
                  <span className={styles.metaPill}>
                    {`Ban ${banStepCount} · Pick ${pickStepCount}${tbStepCount > 0 ? ` · TB ${tbStepCount}` : ""}`}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={`secondary ${styles.addStepBtn}`}
                disabled={steps.length >= 200}
                onClick={() =>
                  setSteps((s) => [
                    ...s,
                    {
                      key: nextStepKey.current++,
                      step: {
                        kind: "ban",
                        actor: "firstBan",
                        categories: [],
                        entryIds: [],
                        avoidRepeatCategory: false,
                        tiedAt: null,
                      },
                    },
                  ])
                }
              >
                {tr("Add step")}
              </button>
            </div>
            {!policy && defaults && (
              <label className="field">
                <span>{tr("Confirm the placement of the second Ban")}</span>
                <select
                  value={placement}
                  required
                  onChange={(event) => {
                    setPlacement(event.target.value);
                    const generated = event.target.value
                      ? twoBanRefereeSteps(
                          wins,
                          event.target.value as "split" | "opening",
                        )
                      : [];
                    setSteps(
                      generated.map((step) => ({
                        key: nextStepKey.current++,
                        step,
                      })),
                    );
                  }}
                >
                  <option value="">{tr("Not set")}</option>
                  <option value="split">
                    {tr("Second Ban after each team's first Pick")}
                  </option>
                  <option value="opening">
                    {tr("Both Bans before any Pick")}
                  </option>
                </select>
              </label>
            )}
            <p className={styles.sectionHint}>
              {tr(
                "Ban steps allow every non-TB map by default. Open step limits only when this round needs an exception.",
              )}
            </p>
            <ol
              className={stepStyles.list}
              aria-label={tr("Finite Ban / Pick sequence")}
            >
              {steps.map(({ key, step }, index) => (
                <RefereeStepEditor
                  key={key}
                  step={step}
                  index={index}
                  count={steps.length}
                  categories={categories}
                  maps={maps}
                  defaultTiedAt={
                    Number.isInteger(wins) && wins > 0 ? wins - 1 : 0
                  }
                  tiedScoreReadOnly={series?.type === "first_to"}
                  onChange={(patch) => update(index, patch)}
                  onMove={(direction) =>
                    setSteps((previous) => {
                      const next = [...previous];
                      [next[index], next[index + direction]] = [
                        next[index + direction],
                        next[index],
                      ];
                      return next;
                    })
                  }
                  onRemove={() =>
                    setSteps((previous) =>
                      previous.filter((_, position) => position !== index),
                    )
                  }
                />
              ))}
            </ol>
          </section>

          <div className={styles.footerBar}>
            <button type="submit">{tr("Save round referee policy")}</button>
          </div>
        </fieldset>
        {error && (
          <p role="alert" className={styles.errorAlert}>
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
