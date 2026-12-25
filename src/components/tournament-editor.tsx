"use client";
import { useArtworkFiles } from "./use-artwork-files";
import { isUploadedArtwork } from "@/lib/edition-artwork-model";
import { CommunityEditor, useCommunity } from "./community-editor";
import { TimelineEditor, useTimeline } from "./timeline-editor";
import { StreamerRoomsEditor, useStreamerRooms } from "./streamer-rooms-editor";
import { seasonSettings, type SeasonSettings } from "@/lib/season-settings";
import { CopyFields, initialCopySections } from "./season-copy-fields";
import type { CopyPreview, Section } from "@/lib/season-copy";
import controls from "./compact-controls.module.css";
import { fmModeNames, type FmPolicy } from "@/lib/mappool-model";
import { ezScoreMultiplierSchema } from "@/lib/statistics-score";
import { coachingEnabled } from "@/lib/editions";
import {
  isMilestoneName,
  isSingleTimeMilestone,
  milestoneName,
  milestoneNames,
  type MilestoneKind,
} from "@/lib/milestone-names";
import { milestonePayload } from "@/lib/milestone-payload";

import { ReadOnlyFields } from "./staff-read-only";
import { appearanceLabel } from "@/i18n/appearance";
import { appearances, type Appearance } from "@/lib/preferences";

import { EligibilityLimitsSummary } from "./eligibility-summary";
import { noEligibilityLimits } from "@/lib/eligibility-model";
import { useAppTranslations } from "@/i18n/shared";

import Image from "next/image";
import { useNow } from "next-intl";
import { useId, useRef, useState, type ReactNode, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  canEndRegistration,
  enrollmentState,
  registrationBlockers,
  questionSchema,
  suggestEditionSlug,
  type Edition,
} from "@/lib/editions";
import type { tournamentForAdmin } from "@/lib/tournament-reads";
import type {
  CreateTournamentInput,
  DeleteTournamentDraftInput,
  TournamentSettingsInput,
} from "@/lib/tournament-write-contracts";
import { isBlankTournamentDraft } from "@/lib/tournament-draft";
import { ConfirmMutation } from "./confirm-mutation";
import { DiscordResultSettingsForm } from "./discord-result-settings";
import type { DiscordResultSettings } from "@/lib/discord-result-contract";
import { WorkspaceTabs } from "./workspace-tabs";
import { TimeZonePicker } from "./time-zone-picker";
import { ApplicationQuestionEditor } from "./application-question-editor";
import { ZonedDateInput } from "./zoned-date-input";
import styles from "./tournament-editor.module.css";

type Workspace = Pick<
  Awaited<ReturnType<typeof tournamentForAdmin>>,
  | "edition"
  | "revision"
  | "applications"
  | "registrationPaused"
  | "readiness"
  | "fmPolicy"
>;
type Identity = Pick<
  Edition,
  "name" | "season" | "summary" | "timeZone" | "branding"
>;

function IdentityFields({
  artwork,
  savedBranding,
  value,
  onChange,
  published,
  children,
  metadata,
  appearanceSection,
}: {
  published: boolean;
  artwork: ReturnType<typeof useArtworkFiles>;
  savedBranding: Identity["branding"];
  value: Identity;
  onChange: (value: Identity) => void;
  children: ReactNode;
  metadata?: ReactNode;
  appearanceSection?: ReactNode;
}) {
  const tr = useAppTranslations();
  const assets = [
    {
      key: "logo",
      label: tr("Square logo"),
      path: "/oclr-s11-square-logo.webp",
    },
    {
      key: "background",
      label: tr("Website background"),
      path: "/oclr-s11-website-background.webp",
    },
    {
      key: "keyVisual",
      label: tr("Key visual"),
      path: "/oclr-s11-key-visual.webp",
    },
  ] as const;
  return (
    <>
      <fieldset className="settings-card form-stack">
        <legend className={styles.visuallyHiddenLegend}>
          {tr("Tournament identity")}
        </legend>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <h2 className={styles.cardTitle}>{tr("Tournament identity")}</h2>
          </div>
          {metadata && (
            <span className={`settings-identity-meta ${styles.metaPill}`}>
              {metadata}
            </span>
          )}
        </div>
        <div className={styles.grid2}>
          <label className="field">
            <span>{tr("Tournament name")}</span>
            <input
              required
              maxLength={100}
              value={value.name}
              onChange={(e) => onChange({ ...value, name: e.target.value })}
            />
          </label>
          <label className="field">
            <span>{tr("Season identifier (optional)")}</span>
            <input
              maxLength={40}
              value={value.season ?? ""}
              onChange={(e) =>
                onChange({ ...value, season: e.target.value || null })
              }
            />
          </label>
          {children}
          <TimeZonePicker
            value={value.timeZone}
            onChange={(timeZone) => onChange({ ...value, timeZone })}
          />
        </div>
        <label className="field">
          <span className={styles.fieldLabelRow}>
            <span>{tr("Summary")}</span>
            <span className={styles.charCount}>
              {value.summary.length} / 2000
            </span>
          </span>
          <textarea
            required={published}
            placeholder={tr("Add approved public copy before publishing.")}
            maxLength={2000}
            value={value.summary}
            onChange={(e) => onChange({ ...value, summary: e.target.value })}
          />
        </label>
      </fieldset>

      <fieldset className="settings-card form-stack">
        <legend className={styles.visuallyHiddenLegend}>
          {tr("Artwork & branding")}
        </legend>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <h2 className={styles.cardTitle}>{tr("Artwork & branding")}</h2>
          </div>
        </div>
        {appearanceSection}
        <p className="small muted">
          {tr(
            "Save up to 5 MB of still JPEG, PNG or WebP images at once. Logos are cropped to a square.",
          )}
        </p>
        {artwork.tooLarge && (
          <p className="error-text" role="alert">
            {tr("Choose up to 5 MB of artwork per save.")}
          </p>
        )}
        <div className="settings-artwork-grid">
          {assets.map((asset) => {
            const local = artwork.files[asset.key];
            const source = local?.preview ?? value.branding[asset.key];
            const existing = savedBranding[asset.key];
            return (
              <div key={asset.key} className={styles.artworkTile}>
                <label className="field">
                  <span>{asset.label}</span>
                  <select
                    value={
                      local?.preview ? "new" : (value.branding[asset.key] ?? "")
                    }
                    onChange={(e) => {
                      artwork.choose(asset.key);
                      onChange({
                        ...value,
                        branding: {
                          ...value.branding,
                          [asset.key]: e.target.value || null,
                        },
                      });
                    }}
                  >
                    {local?.preview && (
                      <option value="new" disabled>
                        {tr("New upload")}
                      </option>
                    )}
                    {existing && isUploadedArtwork(existing) && (
                      <option value={existing}>{tr("Current upload")}</option>
                    )}
                    <option value="">{tr("No edition artwork")}</option>
                    {(asset.key === "logo" || asset.key === "keyVisual") && (
                      <>
                        <option value="/archive/s10/thumbnail.webp">
                          {tr("OCLR Season 10 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s9/thumbnail.webp">
                          {tr("OCLR Season 9 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s8/thumbnail.webp">
                          {tr("OCLR Season 8 — ")}
                          {asset.label}
                        </option>
                      </>
                    )}
                    {(asset.key === "logo" || asset.key === "keyVisual") && (
                      <>
                        <option value="/archive/s1/key-visual.webp">
                          {tr("OCLR Season 1 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s2/key-visual.avif">
                          {tr("OCLR Season 2 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s3/key-visual.avif">
                          {tr("OCLR Season 3 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s4/key-visual.avif">
                          {tr("OCLR Season 4 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s5/key-visual.webp">
                          {tr("OCLR Season 5 (β) — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s6/key-visual.webp">
                          {tr("OCLR Season 6 — ")}
                          {asset.label}
                        </option>
                        <option value="/archive/s7/key-visual.jpg">
                          {tr("OCLR Season 7 — ")}
                          {asset.label}
                        </option>
                      </>
                    )}
                    <option value={asset.path}>
                      {tr("OCLR Season 11 — ")}
                      {asset.label}
                    </option>
                  </select>
                </label>
                <label className="field">
                  <span>{tr("Upload {asset}", { asset: asset.label })}</span>
                  <input
                    type="file"
                    className={styles.artworkInput}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) artwork.choose(asset.key, file);
                      event.target.value = "";
                    }}
                  />
                </label>
                {local?.error && (
                  <p role="alert" className="error-text">
                    {local.error}
                  </p>
                )}
                {(local?.preview || local?.error) && (
                  <button
                    type="button"
                    className={controls.secondary}
                    onClick={() => artwork.choose(asset.key)}
                  >
                    {tr("Discard upload")}
                  </button>
                )}
                <div className={styles.artworkFrame} aria-busy={local?.pending}>
                  {source ? (
                    <Image
                      className="settings-artwork-preview"
                      src={source}
                      alt={asset.label}
                      width={240}
                      height={135}
                      unoptimized
                    />
                  ) : (
                    <span className={styles.artworkEmpty}>
                      {tr("No edition artwork")}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

export function CreateTournamentForm({
  sources = [],
  preview,
}: { sources?: { slug: string; name: string }[]; preview?: CopyPreview } = {}) {
  const [season, setSeason] = useState("");
  const [sections, setSections] = useState<Section[]>(() =>
    initialCopySections(preview?.source),
  );
  const [source, setSource] = useState(preview?.source ?? "");
  const loading = source !== (preview?.source ?? "");
  const tr = useAppTranslations();

  const router = useRouter();
  const slugInput = useRef<HTMLInputElement>(null);
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent) {
    event.preventDefault();
    if (loading || (preview && !sections.length)) return;
    setPending(true);
    setError("");
    try {
      const result = await fetch("/api/admin/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug,
          ...(season.trim() && { season }),
          ...(preview && {
            copy: {
              source: preview.source,
              revision: preview.revision,
              digest: preview.digest,
              sections,
            },
          }),
          confirmed: true,
        } satisfies CreateTournamentInput),
      });
      const data = await result.json();
      if (!result.ok) {
        setError(data.error || "Tournament could not be created.");
        return;
      }
      const workspace = data as Workspace;
      router.push(`/admin/tournaments/${workspace.edition.slug}`);
      router.refresh();
    } catch {
      setError(
        "Connection interrupted. Check the tournament list before retrying.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <ReadOnlyFields>
      <form className={`form-stack ${styles.createCard}`} onSubmit={create}>
        <label className="field">
          <span>{tr("Tournament name")}</span>
          <input
            required
            maxLength={100}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!customSlug)
                setSlug(
                  suggestEditionSlug(event.target.value) ||
                    `oclr-${crypto.randomUUID().slice(0, 8)}`,
                );
            }}
          />
        </label>
        <label className="field">
          {tr("Season")}
          <input
            maxLength={40}
            value={season}
            required={!!preview}
            onChange={(e) => setSeason(e.target.value)}
          />
        </label>
        <div className={styles.slugRow}>
          <p className={styles.slugPreview} id="slug-help">
            /tournaments/{slug || "…"} {tr(" · Permanent after creation.")}
          </p>
          {!customSlug && (
            <button
              type="button"
              className={`secondary ${styles.slugEditBtn}`}
              onClick={() => {
                setCustomSlug(true);
                requestAnimationFrame(() => slugInput.current?.focus());
              }}
            >
              {tr("Edit URL")}
            </button>
          )}
        </div>
        {customSlug && (
          <div>
            <label className="field">
              <span>{tr("Permanent slug")}</span>
              <input
                ref={slugInput}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                maxLength={80}
                value={slug}
                onChange={(e) => {
                  setCustomSlug(true);
                  setSlug(e.target.value);
                }}
                aria-describedby="slug-help"
              />
            </label>
          </div>
        )}
        {sources.length > 0 && (
          <label className="field">
            {tr("Copy settings from")}
            <select
              disabled={pending}
              value={source}
              onChange={(e) => {
                const next = e.target.value;
                setSource(next);
                setSections(initialCopySections(next));
                setError("");
                router.replace(
                  next
                    ? `/admin/tournaments/new?copyFrom=${encodeURIComponent(next)}`
                    : "/admin/tournaments/new",
                  { scroll: false },
                );
              }}
            >
              <option value="">{tr("Blank tournament")}</option>
              {sources.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name} ({s.slug})
                </option>
              ))}
            </select>
          </label>
        )}
        {preview && !loading && (
          <CopyFields
            key={preview.digest}
            preview={preview}
            sections={sections}
            onChange={setSections}
          />
        )}
        {error && (
          <p role="alert" className="notice error-text">
            {tr(error)}
          </p>
        )}
        <div className={styles.createFooter}>
          <button
            className={styles.createSubmit}
            disabled={
              pending ||
              loading ||
              Boolean(
                preview &&
                (!sections.length ||
                  !season.trim() ||
                  !slug ||
                  slug === source),
              )
            }
          >
            {pending ? tr("Creating…") : tr("Create private draft")}
          </button>
        </div>
      </form>
    </ReadOnlyFields>
  );
}

type EditorProps = { data: Workspace; saved: (message: string) => void };

function Save({
  data,
  action,
  fields,
  label,
  saved,
  confirmation = false,
  disabled = false,
}: EditorProps & {
  action: TournamentSettingsInput["action"];
  fields: Record<string, unknown>;
  label: string;
  confirmation?: boolean;
  disabled?: boolean;
}) {
  const tr = useAppTranslations();
  const [original] = useState(() => JSON.stringify(fields));
  const dirty = original !== JSON.stringify(fields);

  return (
    <div className="settings-save">
      <p
        className={`small muted ${styles.saveStatus}`}
        data-dirty={dirty || undefined}
        aria-live="polite"
      >
        {dirty ? tr("Unsaved changes") : tr("Saved settings")}
      </p>
      <ConfirmMutation
        loadingFeedback="button"
        className={controls.primary}
        requireConfirmation={confirmation}
        disabled={disabled}
        label={label}
        title={label}
        description={
          confirmation
            ? tr(
                "Completing this tournament pauses registration. Competition records and past applications are preserved.",
              )
            : undefined
        }
        url={`/api/admin/tournaments/${data.edition.slug}`}
        payload={{
          action,
          expectedRevision: data.revision,
          confirmed: true,
          ...fields,
        }}
        onSuccess={() => saved(`${label.replace(/^Save /, "")} saved.`)}
      />
    </div>
  );
}

const defaultFmPolicy: FmPolicy = { fmMode: "free_mod", fmRestrictions: "" };

function General({ data, saved }: EditorProps) {
  const tr = useAppTranslations();

  const [value, setValue] = useState<Identity>({
    name: data.edition.name,
    season: data.edition.season,
    summary: data.edition.summary,
    timeZone: data.edition.timeZone,
    branding: data.edition.branding,
  });
  const [changes, setChanges] = useState<SeasonSettings>({});
  const [settingsRevision, setSettingsRevision] = useState(data.revision);
  if (settingsRevision !== data.revision) {
    setSettingsRevision(data.revision);
    setChanges({});
  }
  const selected = seasonSettings({
    ...data.edition,
    season: value.season,
    seasonSettings: { ...data.edition.seasonSettings, ...changes },
  });
  const rooms = useStreamerRooms(data.edition);
  const artwork = useArtworkFiles();
  const community = useCommunity(data.edition);
  const timeline = useTimeline(data.edition, value.season, data.revision);
  const [status, setStatus] = useState(data.edition.status);
  const [rosterCapacity, setRosterCapacity] = useState(
    data.edition.rosterCapacity?.toString() ?? "",
  );
  const savedCoachesEnabled = coachingEnabled(data.edition);
  const [coachesEnabled, setCoachesEnabled] = useState(savedCoachesEnabled);
  const [previousCoachesEnabled, setPreviousCoachesEnabled] =
    useState(savedCoachesEnabled);
  // A conflict refresh can change this setting without remounting General.
  // Adopt the saved switch while retaining unrelated drafts such as the name.
  if (previousCoachesEnabled !== savedCoachesEnabled) {
    setPreviousCoachesEnabled(savedCoachesEnabled);
    setCoachesEnabled(savedCoachesEnabled);
  }
  const [ezMultiplier, setEzMultiplier] = useState(
    data.edition.ezScoreMultiplier?.toString() ?? "",
  );
  const validEzMultiplier =
    ezMultiplier === "" ||
    ezScoreMultiplierSchema.safeParse(Number(ezMultiplier)).success;
  const [appearance, setAppearance] = useState(
    data.edition.defaultAppearance ?? "site",
  );
  const savedFmPolicy = data.fmPolicy ?? defaultFmPolicy;
  const [fmPolicy, setFmPolicy] = useState(savedFmPolicy);
  const [previousFmPolicy, setPreviousFmPolicy] = useState(savedFmPolicy);
  if (
    previousFmPolicy.fmMode !== savedFmPolicy.fmMode ||
    previousFmPolicy.fmRestrictions !== savedFmPolicy.fmRestrictions
  ) {
    setPreviousFmPolicy(savedFmPolicy);
    setFmPolicy(savedFmPolicy);
  }
  return (
    <ReadOnlyFields>
      <section className={`general-settings form-stack ${styles.sectionStack}`}>
        <IdentityFields
          artwork={artwork}
          savedBranding={data.edition.branding}
          value={value}
          onChange={setValue}
          published={data.edition.published}
          metadata={
            <>
              {tr("Permanent slug: ")}
              <strong>{data.edition.slug}</strong>
            </>
          }
          appearanceSection={
            <div className={styles.grid2}>
              <label className="field">
                <span>{tr("Default tournament appearance")}</span>
                <select
                  value={appearance}
                  onChange={(e) =>
                    setAppearance(e.target.value as "site" | Appearance)
                  }
                >
                  <option value="site">{tr("Use site default")}</option>
                  {appearances.map((item) => (
                    <option key={item} value={item}>
                      {appearanceLabel(item, tr)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted small">
                {tr(
                  "Use tournament/site defaults: the current tournament takes priority, otherwise use the site default. Explicit visitor preferences take priority over both.",
                )}
              </p>
            </div>
          }
        >
          <label className="field">
            <span>{tr("Tournament status")}</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Edition["status"])}
            >
              <option value="upcoming">{tr("Upcoming")}</option>
              <option value="live">{tr("Live")}</option>
              <option value="completed">{tr("Completed")}</option>
            </select>
          </label>
        </IdentityFields>

        {!data.edition.archive && (
          <fieldset className={`settings-card form-stack ${controls.fields}`}>
            <legend>{tr("Season templates")}</legend>
            {(
              [
                [
                  "playoffs",
                  tr("Four groups, 12 teams, single Grand Final"),
                  "four-groups-v1",
                ],
                ["referee", tr("BO11 / BO13 split bans (v1)"), "split-v1"],
                [
                  "exTiers",
                  tr("Check EX lineups against published draft tiers"),
                  true,
                ],
                ["branding", tr("Use Nebula Bloom artwork"), "nebula-v1"],
                ["ratingImport", tr("Allow ETX imports"), true],
                [
                  "ratingRefresh",
                  tr("Refresh SIP and ETX for accepted players"),
                  true,
                ],
                ["ratings", tr("Show player ratings in this tournament"), true],
              ] as const
            ).map(([key, label, on]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={selected[key] === on}
                  onChange={(e) =>
                    setChanges({
                      ...changes,
                      [key]: e.target.checked
                        ? on
                        : on === true
                          ? false
                          : "standard",
                    })
                  }
                />{" "}
                {label}
              </label>
            ))}
            <details>
              <summary>{tr("Artwork by page")}</summary>
              <div className="settings-artwork-grid">
                {(
                  [
                    ["banner", tr("Tournament banner")],
                    ["dashboard", tr("Admin dashboard")],
                    ["draft", tr("Draft broadcast")],
                    ["result", tr("Discord result image")],
                  ] as const
                ).map(([key, label]) => (
                  <label className="field" key={key}>
                    {label}
                    <select
                      value={selected.artwork[key] ?? ""}
                      onChange={(e) => {
                        const artwork = { ...selected.artwork };
                        const value = e.target.value;
                        if (value === "standard" || value === "nebula-v1")
                          artwork[key] = value;
                        else delete artwork[key];
                        setChanges({ ...changes, artwork });
                      }}
                    >
                      <option value="">{tr("Use tournament default")}</option>
                      <option value="standard">{tr("Standard")}</option>
                      <option value="nebula-v1">
                        {tr("S11 · Nebula Bloom")}
                      </option>
                    </select>
                  </label>
                ))}
              </div>
            </details>
            {selected.playoffs === "four-groups-v1" && (
              <label className="field">
                {tr("Suggested playoff schedule (weeks)")}
                <select
                  value={selected.playoffWeeks}
                  onChange={(e) =>
                    setChanges({
                      ...changes,
                      playoffWeeks: e.target.value === "4" ? 4 : 3,
                    })
                  }
                >
                  <option>3</option>
                  <option>4</option>
                </select>
              </label>
            )}
          </fieldset>
        )}
        <TimelineEditor {...timeline} />
        <CommunityEditor {...community} />
        <StreamerRoomsEditor {...rooms} />
        <div className={styles.generalCards}>
          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Mappool FM policy")}
            </legend>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>{tr("Mappool FM policy")}</h2>
            </div>
            <label className="field">
              <span>{tr("FM mode")}</span>
              <select
                value={fmPolicy.fmMode}
                onChange={(e) =>
                  setFmPolicy({
                    ...fmPolicy,
                    fmMode: e.target.value as FmPolicy["fmMode"],
                  })
                }
              >
                <option value="free_mod">{fmModeNames.free_mod}</option>
                <option value="force_mod">{fmModeNames.force_mod}</option>
              </select>
            </label>
            <label className="field">
              <span>{tr("FM restrictions (optional)")}</span>
              <textarea
                rows={1}
                className={styles.fmRestrictions}
                value={fmPolicy.fmRestrictions}
                onChange={(e) =>
                  setFmPolicy({ ...fmPolicy, fmRestrictions: e.target.value })
                }
                maxLength={2000}
              />
            </label>
          </fieldset>
          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Teams")}
            </legend>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>{tr("Teams")}</h2>
            </div>
            <label className="field">
              <span>{tr("Roster capacity (optional)")}</span>
              <input
                type="number"
                min={1}
                max={256}
                value={rosterCapacity}
                onChange={(e) => setRosterCapacity(e.target.value)}
              />
            </label>
            <p className="muted small">
              {tr(
                "The roster capacity applies to every team and includes the captain.",
              )}
            </p>
            <div className={styles.toggleBox}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={coachesEnabled}
                  onChange={(e) => setCoachesEnabled(e.target.checked)}
                />
                <span>{tr("Enable coaches for this tournament")}</span>
              </label>
            </div>
          </fieldset>

          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Statistics")}
            </legend>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>{tr("Statistics")}</h2>
            </div>
            <label className="field">
              <span>{tr("EZ statistics score multiplier (optional)")}</span>
              <input
                type="number"
                min={0.0001}
                max={100}
                step="0.0001"
                value={ezMultiplier}
                aria-invalid={!validEzMultiplier || undefined}
                onChange={(event) => setEzMultiplier(event.target.value)}
              />
            </label>
            <p className="muted small">
              {tr(
                "Uses MP score × multiplier for EZ, including combined mods. Blank uses 1. Saving recalculates statistics from published scores.",
              )}
            </p>
            <p className="muted small">
              {tr("Adjusted scores are rounded to the nearest whole number.")}
            </p>
            {!validEzMultiplier && (
              <p role="alert">
                {tr(
                  "Enter a multiplier from 0.0001 to 100 with up to 4 decimal places.",
                )}
              </p>
            )}
          </fieldset>
        </div>

        <Save
          data={data}
          saved={saved}
          action="general"
          fields={{
            ...value,
            status,
            ...(Object.keys(changes).length ? { seasonSettings: changes } : {}),
            ...rooms.fields,
            ...timeline.fields,
            ...community.fields,
            ...artwork.fields,
            coachesEnabled,
            fmPolicy,
            ezScoreMultiplier:
              ezMultiplier === ""
                ? data.edition.ezScoreMultiplier === undefined
                  ? undefined
                  : null
                : Number(ezMultiplier),
            rosterCapacity:
              rosterCapacity === ""
                ? data.edition.rosterCapacity === undefined
                  ? undefined
                  : null
                : Number(rosterCapacity),
            defaultAppearance: appearance === "site" ? null : appearance,
          }}
          label={tr("Save general settings")}
          disabled={
            !artwork.valid ||
            !validEzMultiplier ||
            !rooms.valid ||
            !timeline.valid ||
            !community.valid
          }
          confirmation={
            status === "completed" && data.edition.status !== "completed"
          }
        />
      </section>
    </ReadOnlyFields>
  );
}

function Rules({ data, saved }: EditorProps) {
  const tr = useAppTranslations();

  const [configured, setConfigured] = useState(Boolean(data.edition.rules));
  const [version, setVersion] = useState(data.edition.rules?.version ?? "");
  const [sections, setSections] = useState(
    data.edition.rules?.sections ?? [{ heading: "", body: "" }],
  );
  const [limits, setLimits] = useState(
    data.edition.automaticEligibility ?? noEligibilityLimits,
  );
  const [graceMin, setGraceMin] = useState(
    String(data.edition.rankGraceRange?.minRank ?? ""),
  );
  const [graceMax, setGraceMax] = useState(
    String(data.edition.rankGraceRange?.maxRank ?? ""),
  );
  const [eligibility, setEligibility] = useState(
    data.edition.eligibility ?? "",
  );
  return (
    <ReadOnlyFields>
      <section className={`panel form-stack ${styles.sectionStack}`}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <h2 className={styles.cardTitle}>{tr("Rules & eligibility")}</h2>
          </div>
          <span
            className={styles.metaPill}
            data-tone={configured ? "ok" : undefined}
          >
            {configured && version.trim() ? version.trim() : tr("Optional")}
          </span>
        </div>

        <fieldset className="settings-card form-stack">
          <legend className={styles.visuallyHiddenLegend}>
            {tr("Rules release")}
          </legend>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>{tr("Rules release")}</h3>
          </div>
          <div className={styles.grid2}>
            <div className={styles.toggleBox}>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={configured}
                  onChange={(e) => setConfigured(e.target.checked)}
                />
                <span>{tr("Configure approved rules")}</span>
              </label>
              <p className="small muted">
                {tr(
                  "This is the published identifier players acknowledge. Use a new identifier when rules change; past acknowledgments remain attached to the original release.",
                )}
              </p>
            </div>
            {configured && (
              <label className="field">
                <span>{tr("Rules version")}</span>
                <input
                  value={version}
                  maxLength={80}
                  onChange={(e) => setVersion(e.target.value)}
                />
              </label>
            )}
          </div>

          {configured && (
            <>
              {sections.map((s, i) => (
                <fieldset className={styles.itemCard} key={i}>
                  <legend className={styles.visuallyHiddenLegend}>
                    {tr("Rules section ")}
                    {i + 1}
                  </legend>
                  <div className={styles.itemCardHead}>
                    <div className={styles.itemCardTitle}>
                      <span className={styles.stepNum}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span>
                        {s.heading.trim() || `${tr("Rules section ")}${i + 1}`}
                      </span>
                    </div>
                    <div className={styles.itemActions}>
                      <button
                        type="button"
                        className={`${controls.secondary} ${controls.icon}`}
                        disabled={!i}
                        aria-label={`${tr("Move section ")}${i + 1} ${tr(" up")}`}
                        title={`${tr("Move section ")}${i + 1} ${tr(" up")}`}
                        onClick={() =>
                          setSections(
                            sections.map((v, j) =>
                              j === i - 1
                                ? sections[i]
                                : j === i
                                  ? sections[i - 1]
                                  : v,
                            ),
                          )
                        }
                      >
                        <span aria-hidden="true">↑</span>
                      </button>
                      <button
                        type="button"
                        className={`${controls.danger} ${controls.icon}`}
                        disabled={sections.length === 1}
                        aria-label={`${tr("Remove section ")}${i + 1}`}
                        title={`${tr("Remove section ")}${i + 1}`}
                        onClick={() =>
                          setSections(sections.filter((_, j) => j !== i))
                        }
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </div>
                  </div>
                  <div className={styles.itemCardBody}>
                    <label className="field">
                      <span>
                        {tr("Section ")}
                        {i + 1} {tr(" heading")}
                      </span>
                      <input
                        maxLength={200}
                        value={s.heading}
                        onChange={(e) =>
                          setSections(
                            sections.map((v, j) =>
                              i === j ? { ...v, heading: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>
                        {tr("Section ")}
                        {i + 1} {tr(" content")}
                      </span>
                      <textarea
                        rows={6}
                        maxLength={20000}
                        value={s.body}
                        onChange={(e) =>
                          setSections(
                            sections.map((v, j) =>
                              i === j ? { ...v, body: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                </fieldset>
              ))}
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={sections.length >= 32}
                  onClick={() =>
                    setSections([...sections, { heading: "", body: "" }])
                  }
                >
                  {tr("Add rules section")}
                </button>
              </div>
            </>
          )}
        </fieldset>

        <div className={styles.grid2}>
          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Automatic eligibility")}
            </legend>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>
                {tr("Automatic eligibility")}
              </h3>
            </div>
            <p className="small muted">
              {"osu!standard"} ·{" "}
              {tr(
                "All configured limits apply together, inclusively. Empty fields impose no restriction.",
              )}
            </p>
            <div className="form-grid">
              {(["minPp", "maxPp", "minRank", "maxRank"] as const).map(
                (key) => (
                  <label className="field" key={key}>
                    <span>
                      {tr(
                        key === "minPp"
                          ? "Minimum PP"
                          : key === "maxPp"
                            ? "Maximum PP"
                            : key === "minRank"
                              ? "Minimum numeric rank (rank ≥)"
                              : "Maximum numeric rank (rank ≤)",
                      )}
                    </span>
                    <input
                      type="number"
                      min={key.endsWith("Rank") ? 1 : 0}
                      step={key.endsWith("Rank") ? 1 : "any"}
                      value={limits[key] ?? ""}
                      onChange={(e) =>
                        setLimits({
                          ...limits,
                          [key]:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ),
              )}
            </div>
          </fieldset>

          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Rank grace range (manual review)")}
            </legend>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>
                {tr("Rank grace range (manual review)")}
              </h3>
            </div>
            <p className="small muted">
              {tr(
                "Optional organizer-approved numeric rank range. Rank-only failures in this range may submit for review; PP limits still apply. No application is automatically accepted or deferred.",
              )}
            </p>
            <div className="form-grid">
              <label className="field">
                <span>{tr("Grace minimum numeric rank")}</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={graceMin}
                  onChange={(e) => setGraceMin(e.target.value)}
                />
              </label>
              <label className="field">
                <span>{tr("Grace maximum numeric rank")}</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={graceMax}
                  onChange={(e) => setGraceMax(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>{tr("Eligibility disclosure")}</span>
              <textarea
                rows={4}
                maxLength={4000}
                value={eligibility}
                onChange={(e) => setEligibility(e.target.value)}
              />
            </label>
          </fieldset>
        </div>

        <EligibilityLimitsSummary limits={limits} />

        <Save
          data={data}
          saved={saved}
          action="rules"
          fields={{
            rules: configured ? { version, sections } : null,
            eligibility: eligibility.trim() || null,
            automaticEligibility: limits,
            rankGraceRange:
              graceMin || graceMax
                ? { minRank: Number(graceMin), maxRank: Number(graceMax) }
                : null,
          }}
          label={tr("Save rules & eligibility")}
        />
      </section>
    </ReadOnlyFields>
  );
}

function Registration({ data, saved }: EditorProps) {
  const tr = useAppTranslations();

  const now = useNow({ updateInterval: 30_000 });
  const e = data.edition;
  const [configured, setConfigured] = useState(Boolean(e.registration));
  const [enabled, setEnabled] = useState(e.registration?.enabled ?? false);
  const [opensAt, setOpens] = useState<string | null>(
    e.registration?.opensAt ?? null,
  );
  const [closesAt, setCloses] = useState<string | null>(
    e.registration?.closesAt ?? null,
  );
  const [withdrawUntil, setWithdraw] = useState<string | null>(
    e.registration?.withdrawUntil ?? null,
  );
  const [opensValid, setOpensValid] = useState(Boolean(opensAt));
  const [closesValid, setClosesValid] = useState(Boolean(closesAt));
  const [withdrawValid, setWithdrawValid] = useState(true);
  const [questions, setQuestions] = useState(
    e.registration?.questions ?? e.questionTemplate ?? [],
  );
  const [publicIntroductionQuestionId, setPublicIntroductionQuestionId] =
    useState(
      e.registration?.publicIntroductionQuestionId ??
        e.introductionTemplateId ??
        "",
    );
  const [confirmedIntroduction, setConfirmedIntroduction] = useState(false);
  const introductionQuestion = questions.find(
    (q) => q.id === publicIntroductionQuestionId && q.type === "text",
  );
  const pendingIntroduction = Boolean(
    e.introductionTemplateId && introductionQuestion,
  );
  const registration = configured
    ? {
        enabled,
        opensAt,
        closesAt,
        withdrawUntil,
        questions,
        publicIntroductionQuestionId: introductionQuestion?.id ?? null,
      }
    : null;
  const [original] = useState(() => JSON.stringify(registration));
  const dirty = original !== JSON.stringify(registration);
  const closed = enrollmentState(e, now) === "closed";
  const canEnd = canEndRegistration(e, now);
  const blockers = registrationBlockers(
    e,
    data.readiness.some(
      (item) => item.label === "Privacy configuration" && item.ready,
    ),
  );

  return (
    <ReadOnlyFields>
      <section className={`panel form-stack ${styles.sectionStack}`}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <h2 className={styles.cardTitle}>{tr("Registration settings")}</h2>
          </div>
          <div className={styles.registrationActions}>
            <span
              className={styles.metaPill}
              data-tone={
                closed
                  ? undefined
                  : data.registrationPaused
                    ? "warn"
                    : configured && enabled
                      ? "ok"
                      : undefined
              }
            >
              {closed
                ? tr("Registration closed")
                : data.registrationPaused
                  ? tr("Paused")
                  : configured && enabled
                    ? tr("Enabled")
                    : tr("Not enabled")}
            </span>
            {canEnd && (
              <ConfirmMutation
                destructive
                className={controls.danger}
                label={tr("End registration now")}
                title={tr("End registration now")}
                confirmLabel={tr("End registration now")}
                description={tr(
                  "Set the registration deadline to now and stop accepting new applications.",
                )}
                disabled={
                  dirty || !opensValid || !closesValid || !withdrawValid
                }
                url={`/api/admin/tournaments/${e.slug}`}
                payload={
                  {
                    action: "end-registration",
                    expectedRevision: data.revision,
                    confirmed: true,
                  } satisfies TournamentSettingsInput
                }
                onSuccess={() => saved(tr("Registration closed"))}
              >
                <dl className="detail-list">
                  <div>
                    <dt>{tr("Tournament")}</dt>
                    <dd>
                      {e.name} · {e.slug}
                    </dd>
                  </div>
                </dl>
              </ConfirmMutation>
            )}
          </div>
        </div>

        {data.registrationPaused && (
          <div className={styles.pausedBanner}>
            <p className="small">
              {tr("Registration remains paused by tournament operations.")}
            </p>
            <ConfirmMutation
              loadingFeedback="button"
              requireConfirmation={false}
              label={tr("Resume registration")}
              title={tr("Resume registration")}
              disabled={blockers.length > 0 || !e.registration}
              url={`/api/admin/tournaments/${e.slug}`}
              payload={
                {
                  action: "enrollment",
                  paused: false,
                  expectedRevision: data.revision,
                  confirmed: true,
                } satisfies TournamentSettingsInput
              }
              onSuccess={() =>
                saved(
                  tr(
                    "Registration pause removed. Enablement and time window still apply.",
                  ),
                )
              }
            />
          </div>
        )}

        <div className={styles.grid2}>
          <fieldset className="settings-card form-stack">
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Registration window & enablement")}
            </legend>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>
                {tr("Registration window & enablement")}
              </h3>
            </div>
            <div className={styles.toggleBox}>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={configured}
                  onChange={(e) => setConfigured(e.target.checked)}
                />
                <span>{tr("Configure registration window")}</span>
              </label>
            </div>
            {configured && (
              <>
                <ZonedDateInput
                  label={tr("Registration opens")}
                  value={opensAt}
                  timeZone={e.timeZone}
                  onChange={setOpens}
                  onValidityChange={setOpensValid}
                />
                <ZonedDateInput
                  label={tr("Registration closes")}
                  value={closesAt}
                  timeZone={e.timeZone}
                  onChange={setCloses}
                  onValidityChange={setClosesValid}
                />
                {blockers.length > 0 && (
                  <aside className="registration-blockers">
                    <strong>{tr("Before enabling registration")}</strong>
                    <ul>
                      {blockers.map((message) => (
                        <li key={message}>{tr(message)}</li>
                      ))}
                    </ul>
                  </aside>
                )}
                <div className={styles.toggleBox}>
                  <label className="check-field">
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={!enabled && blockers.length > 0}
                      onChange={(e) => setEnabled(e.target.checked)}
                    />
                    <span>{tr("Enable registration during this window")}</span>
                  </label>
                </div>
              </>
            )}
          </fieldset>

          <fieldset className="settings-card form-stack" disabled={!configured}>
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Withdrawal deadline")}
            </legend>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardTitle}>{tr("Withdrawal deadline")}</h3>
            </div>
            <ZonedDateInput
              label={tr("Withdrawal deadline")}
              value={withdrawUntil}
              timeZone={e.timeZone}
              onChange={setWithdraw}
              onValidityChange={setWithdrawValid}
              optional
            />
            <label className="field">
              <span>{tr("Public self introduction question")}</span>
              <select
                aria-label={tr("Public self introduction question")}
                value={introductionQuestion?.id ?? ""}
                onChange={(event) => {
                  setConfirmedIntroduction(false);
                  setPublicIntroductionQuestionId(event.target.value);
                }}
              >
                <option value="">{tr("Not set")}</option>
                {questions
                  .filter((q) => q.type === "text")
                  .map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.label}
                    </option>
                  ))}
              </select>
            </label>
            <p className="muted small">
              {tr(
                "The selected answer is public for accepted players, including existing submissions. Select only the self introduction intended for publication.",
              )}
            </p>
            {pendingIntroduction && (
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={confirmedIntroduction}
                  onChange={(event) =>
                    setConfirmedIntroduction(event.target.checked)
                  }
                />
                <span>
                  {tr(
                    "I confirm that accepted players’ answers to this question will be public for this tournament.",
                  )}
                </span>
              </label>
            )}
          </fieldset>
        </div>

        <fieldset className="settings-card form-stack" disabled={!configured}>
          <legend className={styles.visuallyHiddenLegend}>
            {tr("Application questions")}
          </legend>
          <div className={styles.cardHeader}>
            <h3 className={styles.cardTitle}>{tr("Application questions")}</h3>
            <span className={styles.metaPill}>
              {tr("{count, plural, one {# question} other {# questions}}", {
                count: questions.length,
              })}
            </span>
          </div>
          <div className="form-stack">
            {questions.map((q, i) => (
              <fieldset
                className={`application-question ${styles.itemCard}`}
                key={q.id}
              >
                <legend className={styles.visuallyHiddenLegend}>
                  {tr("Question ")}
                  {i + 1}
                </legend>
                <div className={styles.itemCardHead}>
                  <div className={styles.itemCardTitle}>
                    <span className={styles.stepNum}>#{i + 1}</span>
                    <span>
                      {q.label.trim() || `${tr("Question ")}${i + 1}`}
                    </span>
                  </div>
                  <div className={styles.itemActions}>
                    <button
                      type="button"
                      className={`${controls.secondary} ${controls.icon}`}
                      disabled={!i}
                      aria-label={`${tr("Move question ")}${i + 1} ${tr(" up")}`}
                      title={`${tr("Move question ")}${i + 1} ${tr(" up")}`}
                      onClick={() =>
                        setQuestions(
                          questions.map((v, j) =>
                            j === i - 1
                              ? questions[i]
                              : j === i
                                ? questions[i - 1]
                                : v,
                          ),
                        )
                      }
                    >
                      <span aria-hidden="true">↑</span>
                    </button>
                    <button
                      type="button"
                      className={`${controls.danger} ${controls.icon}`}
                      aria-label={`${tr("Remove question ")}${i + 1}`}
                      title={`${tr("Remove question ")}${i + 1}`}
                      onClick={() =>
                        setQuestions(questions.filter((_, j) => j !== i))
                      }
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                </div>
                <div className={styles.itemCardBody}>
                  <ApplicationQuestionEditor
                    question={q}
                    index={i}
                    onChange={(question) => {
                      if (q.id === publicIntroductionQuestionId)
                        setConfirmedIntroduction(false);
                      setQuestions(
                        questions.map((value, index) =>
                          index === i ? question : value,
                        ),
                      );
                    }}
                  />
                </div>
              </fieldset>
            ))}
            <div className="actions">
              <button
                type="button"
                className="secondary"
                disabled={questions.length >= 16}
                onClick={() =>
                  setQuestions([
                    ...questions,
                    {
                      id: `question_${crypto.randomUUID().slice(0, 8)}`,
                      label: "",
                      required: false,
                      type: "text",
                      maxLength: 500,
                    },
                  ])
                }
              >
                {tr("Add question")}
              </button>
            </div>
          </div>
        </fieldset>

        <Save
          data={data}
          saved={saved}
          action="registration"
          fields={{
            registration,
            ...(configured &&
              pendingIntroduction &&
              confirmedIntroduction && { confirmPublicIntroduction: true }),
          }}
          label={tr("Save registration settings")}
          disabled={
            configured &&
            (questions.some(
              (question) => !questionSchema.safeParse(question).success,
            ) ||
              !opensValid ||
              !closesValid ||
              !withdrawValid ||
              (enabled &&
                (blockers.length > 0 ||
                  (pendingIntroduction && !confirmedIntroduction))))
          }
        />
      </section>
    </ReadOnlyFields>
  );
}

function Schedule({ data, saved }: EditorProps) {
  const tr = useAppTranslations();

  const [schedule, setSchedule] = useState(
    data.edition.schedule.map((s, id) => ({ ...s, id })),
  );
  const nextId = useRef(schedule.length);
  const [invalid, setInvalid] = useState<Record<number, boolean>>({});
  return (
    <ReadOnlyFields>
      <section className={`panel form-stack ${styles.sectionStack}`}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleGroup}>
            <h2 className={styles.cardTitle}>
              {tr("Competition times and milestones")}
            </h2>
          </div>
          <span className={styles.metaPill}>{schedule.length} / 64</span>
        </div>

        <p className="muted small">
          {tr("Registration dates are maintained in Registration settings.")}{" "}
          {tr("Leave unconfirmed dates blank for TBA.")}
        </p>

        {schedule.map((s, i) => (
          <fieldset key={s.id} className={styles.itemCard}>
            <legend className={styles.visuallyHiddenLegend}>
              {tr("Milestone ")}
              {i + 1}
            </legend>
            <div className={styles.itemCardHead}>
              <div className={styles.itemCardTitle}>
                <span className={styles.stepNum}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span>
                  {s.kind && isMilestoneName(s.kind, s.label)
                    ? milestoneName(s.label, tr)
                    : s.label || `${tr("Milestone ")}${i + 1}`}
                </span>
              </div>
              <div className={styles.itemActions}>
                <button
                  type="button"
                  className={`${controls.secondary} ${controls.icon}`}
                  disabled={!i}
                  aria-label={`${tr("Move milestone ")}${i + 1} ${tr(" up")}`}
                  title={`${tr("Move milestone ")}${i + 1} ${tr(" up")}`}
                  onClick={() =>
                    setSchedule(
                      schedule.map((v, j) =>
                        j === i - 1
                          ? schedule[i]
                          : j === i
                            ? schedule[i - 1]
                            : v,
                      ),
                    )
                  }
                >
                  <span aria-hidden="true">↑</span>
                </button>
                <button
                  type="button"
                  className={`${controls.danger} ${controls.icon}`}
                  aria-label={`${tr("Remove milestone ")}${i + 1}`}
                  title={`${tr("Remove milestone ")}${i + 1}`}
                  onClick={() =>
                    setSchedule(schedule.filter((_, j) => i !== j))
                  }
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </div>
            <div className={styles.itemCardBody}>
              <div className={styles.grid3}>
                <label className="field">
                  <span>{tr("Phase type")}</span>
                  <select
                    aria-label={tr("Phase type")}
                    value={s.kind ?? ""}
                    onChange={(e) => {
                      const kind = e.currentTarget.value as MilestoneKind;
                      if (isSingleTimeMilestone(kind)) {
                        setInvalid((old) => ({
                          ...old,
                          [s.id * 2 + 1]: false,
                        }));
                      }
                      setSchedule(
                        schedule.map((v, j) =>
                          j === i
                            ? {
                                ...v,
                                kind,
                                label: milestoneNames[kind][0],
                                ...(isSingleTimeMilestone(kind)
                                  ? { endAt: undefined, precision: undefined }
                                  : {}),
                              }
                            : v,
                        ),
                      );
                    }}
                  >
                    {!s.kind && (
                      <option value="" disabled>
                        {tr("Select a phase")}
                      </option>
                    )}
                    <option value="draft">{milestoneName("draft", tr)}</option>
                    <option value="group">{tr("Group stage")}</option>
                    <option value="knockout">{tr("Knockout stage")}</option>
                    <option value="exhibition">{tr("Exhibition")}</option>
                  </select>
                </label>
                {s.kind && milestoneNames[s.kind].length > 1 && (
                  <label className="field">
                    <span>
                      {tr("Milestone {number} name", { number: i + 1 })}
                    </span>
                    <select
                      aria-label={tr("Milestone {number} name", {
                        number: i + 1,
                      })}
                      value={s.label}
                      onChange={(e) => {
                        const label = e.currentTarget.value;
                        setSchedule(
                          schedule.map((v, j) =>
                            j === i ? { ...v, label } : v,
                          ),
                        );
                      }}
                    >
                      {!isMilestoneName(s.kind, s.label) && (
                        <option value={s.label} disabled>
                          {s.label}
                        </option>
                      )}
                      {milestoneNames[s.kind].map((name) => (
                        <option key={name} value={name}>
                          {milestoneName(name, tr)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!isSingleTimeMilestone(s.kind) && (
                  <label className="field">
                    <span>{tr("Date precision")}</span>
                    <select
                      aria-label={tr("Date precision")}
                      value={s.precision ?? "instant"}
                      onChange={(e) =>
                        setSchedule(
                          schedule.map((v, j) =>
                            j === i
                              ? {
                                  ...v,
                                  precision: e.target.value as
                                    "day" | "instant",
                                }
                              : v,
                          ),
                        )
                      }
                    >
                      <option value="instant">{tr("Date and time")}</option>
                      <option value="day">{tr("Date only")}</option>
                    </select>
                  </label>
                )}
              </div>

              <div
                className={
                  isSingleTimeMilestone(s.kind) ? undefined : styles.grid2
                }
              >
                <ZonedDateInput
                  label={
                    isSingleTimeMilestone(s.kind)
                      ? tr("Milestone {value0} time", { value0: i + 1 })
                      : tr("Start time")
                  }
                  onValidityChange={(valid) =>
                    setInvalid((old) =>
                      old[s.id * 2] === !valid
                        ? old
                        : { ...old, [s.id * 2]: !valid },
                    )
                  }
                  value={s.at}
                  timeZone={data.edition.timeZone}
                  optional
                  onChange={(at) =>
                    setSchedule(
                      schedule.map((v, j) => (j === i ? { ...v, at } : v)),
                    )
                  }
                />
                {s.kind && !isSingleTimeMilestone(s.kind) && (
                  <div>
                    <ZonedDateInput
                      label={tr("End time")}
                      value={s.endAt ?? null}
                      timeZone={data.edition.timeZone}
                      optional
                      onValidityChange={(valid) =>
                        setInvalid((old) =>
                          old[s.id * 2 + 1] === !valid
                            ? old
                            : { ...old, [s.id * 2 + 1]: !valid },
                        )
                      }
                      onChange={(endAt) =>
                        setSchedule(
                          schedule.map((v, j) =>
                            j === i ? { ...v, endAt } : v,
                          ),
                        )
                      }
                    />
                    {s.at &&
                      s.endAt &&
                      Date.parse(s.endAt) < Date.parse(s.at) && (
                        <p role="alert" className="error-text">
                          {tr("End time must not precede start time")}
                        </p>
                      )}
                  </div>
                )}
              </div>
            </div>
          </fieldset>
        ))}

        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={schedule.length >= 64}
            onClick={() =>
              setSchedule([
                ...schedule,
                {
                  kind: "draft",
                  label: milestoneNames.draft[0],
                  at: null,
                  id: nextId.current++,
                },
              ])
            }
          >
            {tr("Add milestone")}
          </button>
        </div>

        <Save
          data={data}
          saved={saved}
          action="schedule"
          fields={{
            schedule: milestonePayload(schedule),
          }}
          disabled={schedule.some(
            (s) =>
              !isMilestoneName(s.kind, s.label) ||
              invalid[s.id * 2] ||
              (s.kind &&
                !isSingleTimeMilestone(s.kind) &&
                (invalid[s.id * 2 + 1] ||
                  (s.at && s.endAt && Date.parse(s.endAt) < Date.parse(s.at)))),
          )}
          label={tr("Save milestones")}
        />
      </section>
    </ReadOnlyFields>
  );
}

function Publication({
  data,
  saved,
  canDeleteDraft,
}: EditorProps & { canDeleteDraft: boolean }) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [confirmSlug, setConfirmSlug] = useState("");
  const readyCount = data.readiness.filter((item) => item.ready).length;

  return (
    <ReadOnlyFields>
      <div className={styles.sectionStack}>
        <section className="panel form-stack">
          <div className={styles.cardHeader}>
            <div className={styles.cardTitleGroup}>
              <h2 className={styles.cardTitle}>{tr("Publication")}</h2>
            </div>
            <span
              className={styles.metaPill}
              data-tone={data.edition.published ? "ok" : "warn"}
            >
              {data.edition.published ? tr("Published") : tr("Private draft")}
            </span>
          </div>

          {data.edition.published ? (
            <div className={styles.pausedBanner}>
              <p>
                {tr(
                  "Unpublishing hides tournament information and pauses registration. Existing competition records are preserved.",
                )}
              </p>
            </div>
          ) : (
            <p className="notice">
              {tr(
                "Publishing makes approved information public. Registration stays paused until explicitly enabled in Registration settings.",
              )}
            </p>
          )}

          {data.readiness.length > 0 && (
            <div className="form-stack">
              <div className={styles.fieldLabelRow}>
                <h3 className={styles.cardTitle}>
                  {tr("Readiness checklist")}
                </h3>
                <span className={styles.metaPill}>
                  {readyCount} / {data.readiness.length}
                </span>
              </div>
              <ul className={styles.readinessGrid}>
                {data.readiness.map((item) => (
                  <li className={styles.readinessItem} key={item.label}>
                    <span>{tr(item.label)}</span>
                    <span
                      className={styles.metaPill}
                      data-tone={item.ready ? "ok" : "warn"}
                    >
                      {item.ready ? tr("Ready") : tr("Needs setup")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={styles.publicationFooter}>
            <ConfirmMutation
              className={
                data.edition.published ? controls.danger : controls.primary
              }
              destructive={data.edition.published}
              label={
                data.edition.published
                  ? tr("Unpublish tournament")
                  : tr("Publish tournament")
              }
              confirmLabel={
                data.edition.published
                  ? tr("Unpublish tournament")
                  : tr("Publish tournament")
              }
              title={
                data.edition.published
                  ? tr("Hide this tournament?")
                  : tr("Publish this tournament?")
              }
              description={tr(
                "Review tournament identity, public wording and the effect on visibility before confirming.",
              )}
              url={`/api/admin/tournaments/${data.edition.slug}`}
              payload={
                {
                  action: "publication",
                  expectedRevision: data.revision,
                  confirmed: true,
                  published: !data.edition.published,
                } satisfies TournamentSettingsInput
              }
              onSuccess={() => {
                saved("Publication updated.");
              }}
            >
              <dl className="detail-list">
                <div>
                  <dt>{tr("Tournament")}</dt>
                  <dd>
                    {data.edition.name} · {data.edition.slug}
                  </dd>
                </div>
              </dl>
            </ConfirmMutation>
          </div>
        </section>

        {canDeleteDraft && isBlankTournamentDraft(data.edition) && (
          <section className={styles.dangerZone}>
            <div>
              <h3>{tr("Delete unused draft")}</h3>
              <p>
                {tr(
                  "Only blank drafts that have never been used can be deleted.",
                )}
              </p>
            </div>
            <ConfirmMutation
              destructive
              className={controls.danger}
              label={tr("Delete unused draft")}
              confirmLabel={tr("Delete unused draft")}
              title={tr("Delete this unused draft?")}
              description={tr(
                "Saved history is retained; the draft will disappear from tournament pages.",
              )}
              url={`/api/admin/tournaments/${data.edition.slug}/delete-draft`}
              payload={
                {
                  expectedRevision: data.revision,
                  confirmed: true,
                  confirmSlug,
                } satisfies DeleteTournamentDraftInput
              }
              canConfirm={confirmSlug === data.edition.slug}
              onError={saved}
              onSuccess={() => router.replace("/admin/tournaments")}
            >
              <p>
                {data.edition.name} · {data.edition.slug}
              </p>
              <label className="field">
                <span>{tr("Type the draft slug to confirm")}</span>
                <input
                  autoComplete="off"
                  value={confirmSlug}
                  onChange={(event) => setConfirmSlug(event.target.value)}
                />
              </label>
            </ConfirmMutation>
          </section>
        )}
      </div>
    </ReadOnlyFields>
  );
}

export function TournamentEditor({
  data,
  canDeleteDraft = false,
  discord = null,
}: {
  data: Workspace;
  canDeleteDraft?: boolean;
  discord?: DiscordResultSettings | null;
}) {
  const tr = useAppTranslations();

  const id = useId();
  const router = useRouter();
  const requested = useSearchParams()?.get("section");
  const section =
    requested &&
    (["general", "registration", "rules", "schedule", "publication"].includes(
      requested,
    ) ||
      (discord && requested === "discord"))
      ? requested
      : "general";
  const [message, setMessage] = useState("");
  const props = { data, saved: setMessage };

  const switchSection = (next: string) => {
    router.replace(
      `/admin/tournaments/${data.edition.slug}/settings?section=${next}`,
      { scroll: false },
    );
    setMessage("");
  };

  return (
    <div className="tournament-settings">
      <WorkspaceTabs
        appearance="line"
        id={id}
        label={tr("Tournament settings")}
        value={section}
        items={[
          { value: "general", label: "General" },
          { value: "registration", label: "Registration" },
          { value: "rules", label: "Rules & eligibility" },
          { value: "schedule", label: "Milestones" },
          { value: "publication", label: "Publication" },
          ...(discord
            ? [{ value: "discord", label: "Discord notifications" }]
            : []),
        ]}
        onChange={switchSection}
      />
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${section}`}
        tabIndex={0}
      >
        {message && (
          <p role="status" className="notice">
            {tr(message)}
          </p>
        )}
        <div hidden={section !== "general"}>
          <General
            key={JSON.stringify({
              name: data.edition.name,
              summary: data.edition.summary,
              status: data.edition.status,
              season: data.edition.season,
              timeZone: data.edition.timeZone,
              branding: data.edition.branding,
              defaultAppearance: data.edition.defaultAppearance,
              ezScoreMultiplier: data.edition.ezScoreMultiplier,
            })}
            {...props}
          />
        </div>
        <div hidden={section !== "registration"}>
          <Registration
            key={JSON.stringify(data.edition.registration)}
            {...props}
          />
        </div>
        <div hidden={section !== "rules"}>
          <Rules
            key={JSON.stringify([
              data.edition.rules,
              data.edition.eligibility,
              data.edition.automaticEligibility,
            ])}
            {...props}
          />
        </div>
        <div hidden={section !== "schedule"}>
          <Schedule key={JSON.stringify(data.edition.schedule)} {...props} />
        </div>
        <div hidden={section !== "publication"}>
          <Publication
            key={String(data.edition.published)}
            {...props}
            canDeleteDraft={canDeleteDraft}
          />
        </div>
        {discord && (
          <div hidden={section !== "discord"}>
            <DiscordResultSettingsForm
              key={data.edition.slug}
              edition={data.edition.slug}
              initial={discord}
            />
          </div>
        )}
      </div>
    </div>
  );
}
