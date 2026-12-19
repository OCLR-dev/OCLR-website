"use client";

import { ArchiveOverview, ArchiveRecordCounts } from "./archive-overview";
import { SheetIcon } from "./sheet-icon";
import controls from "./compact-controls.module.css";
import styles from "./archive-importer.module.css";
import recordStyles from "./archive-records.module.css";

import { ReadOnlyFields, useStaffReadOnly } from "./staff-read-only";
import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  historicalArchiveSchema,
  archiveCounts,
  type HistoricalArchive,
} from "@/lib/historical-archive";
import { ConfirmMutation } from "./confirm-mutation";
import { useRouter } from "next/navigation";
import { ArchiveMpLink } from "./archive-mp-link";
import { supportsArchiveStatistics } from "@/lib/archive-statistics-model";
import { ArchiveSubstitute } from "./archive-substitute";
import { ArchivePlayerExchange } from "./archive-player-exchange";
import { ArchiveStaffResolver } from "./archive-staff-resolver";
import type { HistoricalSeasonPreview } from "@/lib/historical-season-transfer-contract";
import { s1TierFourSourcePair } from "@/lib/s1-archive";
import { historicalSeasonJsonLimit } from "@/lib/request-body-limits";
import { jsonMutationRequest } from "./json-mutation-request";

function ArchiveIdentityResolver({
  person,
  slug,
  revision,
}: {
  person: NonNullable<HistoricalArchive["unresolvedPlayers"]>[number];
  slug: string;
  revision: number;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [username, setUsername] = useState(person.username);
  const [osuId, setOsuId] = useState("");
  const [source, setSource] = useState("");
  const valid =
    /^\d+$/.test(osuId) &&
    Number(osuId) > 0 &&
    Number(osuId) <= 2147483647 &&
    !!username.trim() &&
    !!source.trim();
  return (
    <section className={`${recordStyles.card} ${styles.identityForm}`}>
      <div className={recordStyles.cardHeader}>
        <h2>{tr("Resolve archive identity")}</h2>
      </div>
      <p className={recordStyles.identityMeta}>
        {person.username} · {person.teamId} · {person.source}
      </p>
      <div className={recordStyles.identityFields}>
        <label className="field">
          <span>{tr("Historical username")}</span>
          <input
            maxLength={300}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr("osu! ID")}</span>
          <input
            inputMode="numeric"
            value={osuId}
            onChange={(e) => setOsuId(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr("Identity confirmation source")}</span>
          <input
            maxLength={160}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </label>
      </div>
      <div className={recordStyles.actionsRow}>
        <ConfirmMutation
          label={tr("Resolve archive identity")}
          className={recordStyles.primaryBtn}
          title={tr("Resolve archive identity")}
          description={tr(
            "Link this saved historical identity to the confirmed osu! ID. Published archives show the link immediately; the original roster source and competition records are preserved.",
          )}
          url={`/api/admin/tournaments/${slug}`}
          payload={{
            action: "resolve-archive-identity",
            unresolvedId: person.id,
            username: username.trim(),
            osuId: Number(osuId),
            source: source.trim(),
            expectedRevision: revision,
            confirmed: true,
          }}
          canConfirm={valid}
          disabled={!valid}
          onSuccess={() => router.refresh()}
        >
          <p>
            {person.username !== username.trim() && `${person.username} → `}
            {username.trim()} · {osuId}
          </p>
          <p>{source}</p>
        </ConfirmMutation>
      </div>
    </section>
  );
}

export function ArchiveImporter({
  slug,
  revision,
  published,
  eligible,
  archive,
}: {
  slug: string;
  revision: number;
  published: boolean;
  eligible: boolean;
  archive?: HistoricalArchive;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const readOnly = useStaffReadOnly();
  const transferUrl = `/api/admin/tournaments/${slug}/archive-json`;
  const s1TierFourPair = eligible && archive && s1TierFourSourcePair(archive);
  const pendingMatches =
    archive?.matches.filter(
      (m) => m.review?.status === "pending" && m.review.workingScore,
    ) ?? [];
  const [text, setText] = useState("");
  const [review, setReview] = useState<HistoricalArchive | null>(null);
  const [transfer, setTransfer] = useState<{
    input: unknown;
    preview: HistoricalSeasonPreview;
    revision: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const fileReadGeneration = useRef(0);
  const currentTransfer = transfer?.revision === revision ? transfer : null;

  async function validate() {
    const generation = ++fileReadGeneration.current;
    setError("");
    setReview(null);
    setTransfer(null);
    setSaved(false);
    setChecking(true);
    try {
      const bytes = new TextEncoder().encode(text).byteLength;
      if (bytes > historicalSeasonJsonLimit)
        throw new Error(tr("Archive file exceeds the size limit."));
      const input: unknown = JSON.parse(text);
      if (input && typeof input === "object" && "format" in input) {
        const response = await jsonMutationRequest(
          transferUrl,
          {
            action: "preview",
            expectedRevision: revision,
            package: input,
          },
          true,
        );
        const result = await response.json();
        if (generation !== fileReadGeneration.current) return;
        if (!response.ok) {
          setError(tr(result.error ?? "Invalid archive data."));
          return;
        }
        setTransfer({ input, preview: result, revision });
        return;
      }
      if (bytes > 450000)
        throw new Error(tr("Archive file exceeds the size limit."));
      const parsed = historicalArchiveSchema.safeParse(input);
      if (!parsed.success) {
        setError(
          `${tr("Invalid archive data.")} ${parsed.error.issues[0].path.join(".")}`,
        );
        return;
      }
      if (parsed.data.editionSlug !== slug)
        throw new Error(tr("Archive edition does not match this tournament."));
      setReview(parsed.data);
    } catch (error) {
      if (generation === fileReadGeneration.current)
        setError(
          error instanceof SyntaxError
            ? tr("The request contains invalid JSON.")
            : tr((error as Error).message),
        );
    } finally {
      if (generation === fileReadGeneration.current) setChecking(false);
    }
  }
  const counts =
    currentTransfer?.preview.counts ?? (review ? archiveCounts(review) : null);
  function archiveSaved() {
    setSaved(true);
    setReview(null);
    setTransfer(null);
    setText("");
  }
  return (
    <div className={styles.workspace}>
      <ArchiveOverview
        slug={slug}
        archive={archive}
        eligible={eligible}
        published={published}
        readOnly={readOnly}
      />
      {saved && (
        <p className={styles.saved} role="status">
          <SheetIcon kind="check" />
          {tr(
            "Archive draft saved. Review the saved preview before publishing.",
          )}
        </p>
      )}
      <details
        className={styles.importPanel}
        open={eligible && !published && !readOnly}
      >
        <summary className={styles.importHeading}>
          <SheetIcon kind="upload" />
          <span>{tr("Import archive data")}</span>
          <span className={styles.chevron}>
            <SheetIcon kind="expand" />
          </span>
        </summary>
        <ReadOnlyFields>
          <div className={styles.editor}>
            <p className={styles.help}>
              {tr(
                "Choose a JSON file or paste its contents to preview the import.",
              )}
            </p>
            <div className={styles.sources}>
              <label className={`field ${styles.field}`}>
                <span>{tr("Archive JSON file")}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    const generation = ++fileReadGeneration.current;
                    setText("");
                    setReview(null);
                    setTransfer(null);
                    setChecking(false);
                    setSaved(false);
                    setError("");
                    if (!file) return;
                    if (file.size > historicalSeasonJsonLimit) {
                      setText("");
                      setError(tr("Archive file exceeds the size limit."));
                      return;
                    }
                    try {
                      const contents = await file.text();
                      if (generation === fileReadGeneration.current)
                        setText(contents);
                    } catch {
                      if (generation === fileReadGeneration.current)
                        setError(tr("Could not read the archive file."));
                    }
                  }}
                />
              </label>
              <label className={`field ${styles.field}`}>
                <span>{tr("Archive JSON")}</span>
                <textarea
                  rows={6}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  value={text}
                  onChange={(e) => {
                    // Manual edits supersede any file that is still being read.
                    fileReadGeneration.current++;
                    setText(e.target.value);
                    setReview(null);
                    setTransfer(null);
                    setChecking(false);
                    setSaved(false);
                    setError("");
                  }}
                />
              </label>
            </div>
            <div className={styles.validateRow}>
              <p>
                {tr(
                  "Archive identities do not create accounts, registrations or staff permissions.",
                )}
              </p>
              <button
                type="button"
                className={controls.primary}
                onClick={validate}
                disabled={!text || checking}
                aria-busy={checking}
              >
                <SheetIcon kind="check" />
                {tr("Validate and review archive")}
              </button>
            </div>
            {error && (
              <p role="alert" className="notice error-text">
                {error}
              </p>
            )}
            {counts && (
              <section className={styles.review}>
                <h2>{tr("Review source records")}</h2>
                <ArchiveRecordCounts
                  counts={counts}
                  extra={
                    currentTransfer
                      ? [
                          [tr("Staff"), currentTransfer.preview.staff],
                          [
                            tr("Bracket matches"),
                            currentTransfer.preview.bracketMatches,
                          ],
                          [tr("MP rooms"), currentTransfer.preview.statistics],
                          [
                            tr("Previous releases"),
                            currentTransfer.preview.releaseEvidence,
                          ],
                        ]
                      : undefined
                  }
                />
                {currentTransfer && (
                  <ConfirmMutation
                    label={tr("Save archive draft")}
                    title={tr("Save archive draft")}
                    description={tr(
                      "Save the historical season privately. Previous releases are preserved as evidence for review.",
                    )}
                    url={transferUrl}
                    payload={{
                      action: "import",
                      package: currentTransfer.input,
                      expectedRevision: currentTransfer.revision,
                      previewToken: currentTransfer.preview.previewToken,
                      confirmed: true,
                    }}
                    compressJson
                    disabled={!eligible || published}
                    onSuccess={archiveSaved}
                  />
                )}
                {review && (
                  <div className={styles.sourceReview}>
                    <a href={review.sourceUrl} rel="noreferrer">
                      {tr("Original archive spreadsheet")}
                    </a>
                    {review.notes.length > 0 && (
                      <ul>
                        {review.notes.map((note, i) => (
                          <li key={i}>{note}</li>
                        ))}
                      </ul>
                    )}
                    <details className={recordStyles.drawer}>
                      <summary>{tr("All import fields")}</summary>
                      <div className={recordStyles.drawerBody}>
                        <pre className={`archive-json ${styles.previewJson}`}>
                          {JSON.stringify(review, null, 2)}
                        </pre>
                      </div>
                    </details>
                    <ConfirmMutation
                      label={tr("Save archive draft")}
                      className={controls.primary}
                      title={tr("Save archive draft")}
                      description={tr(
                        "Save these historical source records privately. This replaces any previous archive draft and does not publish results.",
                      )}
                      url={`/api/admin/tournaments/${slug}`}
                      payload={{
                        action: "archive",
                        archive: review,
                        expectedRevision: revision,
                        confirmed: true,
                      }}
                      disabled={!eligible || published || saved}
                      onSuccess={archiveSaved}
                    />
                  </div>
                )}
              </section>
            )}
          </div>
        </ReadOnlyFields>
      </details>
      <ReadOnlyFields>
        {eligible && archive && supportsArchiveStatistics(slug) && (
          <ArchiveMpLink archive={archive} revision={revision} />
        )}
        {eligible && archive && (
          <ArchiveStaffResolver
            key={revision}
            archive={archive}
            revision={revision}
          />
        )}
        {eligible &&
          archive?.formatVersion === 2 &&
          archive.draftMode === "final-tiers" && (
            <>
              <ArchiveSubstitute archive={archive} revision={revision} />
              <ArchivePlayerExchange
                key={revision}
                archive={archive}
                revision={revision}
              />
            </>
          )}
        {s1TierFourPair && (
          <section className={recordStyles.card}>
            <div className={recordStyles.cardHeader}>
              <p className={recordStyles.teamTitle}>
                {
                  archive?.teams.find(
                    (team) => team.id === s1TierFourPair.teamId,
                  )?.name
                }
              </p>
              <span className={recordStyles.countBadge}>
                {s1TierFourPair.people.length}
              </span>
            </div>
            <div className={recordStyles.actionsRow}>
              <ConfirmMutation
                label={tr("Confirm both S1 Tier 4 players")}
                className={recordStyles.primaryBtn}
                title={tr("Confirm both S1 Tier 4 players")}
                url={`/api/admin/tournaments/${slug}`}
                payload={{
                  action: "confirm-s1-tier-four-roster",
                  expectedRevision: revision,
                  confirmed: true,
                }}
              >
                <ul>
                  {s1TierFourPair.people.map((person) => (
                    <li key={person.osuId}>
                      {person.username} · {person.osuId}
                    </li>
                  ))}
                </ul>
                <p>{s1TierFourPair.note}</p>
              </ConfirmMutation>
            </div>
          </section>
        )}
        {eligible &&
          archive?.unresolvedPlayers?.map((person) => (
            <ArchiveIdentityResolver
              key={person.id}
              person={person}
              slug={slug}
              revision={revision}
            />
          ))}
        {pendingMatches.length > 0 && (
          <section className={recordStyles.card}>
            <div className={recordStyles.cardHeader}>
              <h2>{tr("Approve reviewed matches")}</h2>
              <span className={recordStyles.countBadge}>
                {pendingMatches.length}
              </span>
            </div>
            <ul className={recordStyles.pendingList}>
              {pendingMatches.map((m) => (
                <li key={m.id} className={recordStyles.pendingRow}>
                  <span className={recordStyles.pendingLabel}>{m.label}</span>
                  <span className={recordStyles.pendingScore}>
                    {m.review!.workingScore!.join(" : ")}
                  </span>
                </li>
              ))}
            </ul>
            <div className={recordStyles.actionsRow}>
              <ConfirmMutation
                label={tr("Approve reviewed matches")}
                className={recordStyles.primaryBtn}
                title={tr("Approve reviewed matches")}
                description={tr(
                  "Approve these saved historical match scores. Published editions show the approved results immediately; source games are preserved.",
                )}
                url={`/api/admin/tournaments/${slug}`}
                payload={{
                  action: "approve-archive-matches",
                  matchIds: pendingMatches.map((m) => m.id),
                  expectedRevision: revision,
                  confirmed: true,
                }}
                onSuccess={() => router.refresh()}
              />
            </div>
          </section>
        )}
      </ReadOnlyFields>
    </div>
  );
}
