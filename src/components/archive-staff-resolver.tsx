"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { HistoricalArchive } from "@/lib/historical-archive";
import { Avatar } from "./avatar";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./archive-records.module.css";

import type {
  ArchiveStaffCandidate,
  ArchiveStaffLookupInput,
} from "@/lib/archive-staff-write-contract";
export function ArchiveStaffResolver({
  archive,
  revision,
}: {
  archive: HistoricalArchive;
  revision: number;
}) {
  const tr = useAppTranslations();
  const unresolved = archive.staff.flatMap((person, index) =>
    person.osuId === null ? [{ ...person, index }] : [],
  );
  const [index, setIndex] = useState(unresolved[0]?.index ?? -1);
  const person = unresolved.find((p) => p.index === index);
  const [username, setUsername] = useState(person?.username ?? "");
  const [candidate, setCandidate] = useState<ArchiveStaffCandidate | null>(null);
  const [source, setSource] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function clearCandidate() {
    setCandidate(null);
    setSource("");
    setConfirmed(false);
    setError("");
  }
  async function lookup() {
    if (busy || !person) return;
    clearCandidate();
    setBusy(true);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${archive.editionSlug}/archive-staff`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            staffIndex: index,
            username,
            expectedRevision: revision,
          } satisfies ArchiveStaffLookupInput),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(tr(result.error));
        return;
      }
      setCandidate(result as ArchiveStaffCandidate);
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  if (!unresolved.length) return null;
  const valid = !!candidate && confirmed && !!source.trim();
  return (
    <section
      className={`archive-staff-resolver ${styles.card}`}
      aria-label={tr("Historical staff identities")}
    >
      <div className={styles.cardHeader}>
        <h2>{tr("Historical staff identities")}</h2>
        <span className={styles.countBadge}>{unresolved.length}</span>
      </div>
      <fieldset
        className={`staff-readonly-fields ${styles.fieldset}`}
        disabled={busy}
      >
        <div className={styles.resolverGrid}>
          <label className="field">
            <span>{tr("Historical staff member")}</span>
            <select
              value={index}
              onChange={(event) => {
                const next = Number(event.target.value);
                setIndex(next);
                setUsername(
                  unresolved.find((p) => p.index === next)?.username ?? "",
                );
                clearCandidate();
              }}
            >
              {unresolved.map((p) => (
                <option key={p.index} value={p.index}>
                  {p.username} · {p.position}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.lookupFieldGroup}>
            <label className="field">
              <span>{tr("Current osu! username")}</span>
              <input
                maxLength={100}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  clearCandidate();
                }}
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={!username.trim()}
              onClick={lookup}
              aria-busy={busy}
            >
              {busy ? tr("Looking up…") : tr("Look up osu! username")}
            </button>
          </div>
        </div>
        {person && <p className={styles.sourceNote}>{person.source}</p>}
      </fieldset>
      {error && (
        <p className={styles.alertError} role="alert">
          {error}
        </p>
      )}
      {candidate && (
        <div className={styles.candidateBox} key={`${index}:${candidate.osuId}`}>
          <div
            className={`contributor-identity ${styles.candidateHeader}`}
            role="status"
          >
            <Avatar
              osuId={candidate.osuId}
              username={candidate.username}
              avatarUrl={candidate.avatarUrl ?? undefined}
            />
            <a
              href={`https://osu.ppy.sh/users/${candidate.osuId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {candidate.username} · {candidate.osuId}
            </a>
          </div>
          <p className={styles.cautionHint}>
            {tr(
              "A current username match does not prove historical identity. Check independent evidence before linking; keep uncertain names unresolved.",
            )}
          </p>
          <label className="field">
            <span>{tr("Identity confirmation source")}</span>
            <input
              maxLength={160}
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              {tr(
                "I verified this account matches the historical staff member.",
              )}
            </span>
          </label>
          <div className={styles.actionsRow}>
            <ConfirmMutation
              label={tr("Link historical staff identity")}
              className={styles.primaryBtn}
              title={tr("Link historical staff identity")}
              description={tr(
                "Save the confirmed UID while preserving the historical name and role. This does not grant staff access.",
              )}
              url={`/api/admin/tournaments/${archive.editionSlug}`}
              disabled={!valid}
              canConfirm={valid}
              onError={(message) => {
                setError(tr(message));
                setCandidate(null);
                setConfirmed(false);
              }}
              payload={{
                action: "resolve-archive-staff",
                staffIndex: index,
                username: candidate.username,
                osuId: candidate.osuId,
                source: source.trim(),
                identityConfirmed: confirmed,
                expectedRevision: revision,
                confirmed: true,
              }}
            >
              <p>
                {person?.username} → {candidate.username} · {candidate.osuId}
              </p>
              <p>{source}</p>
            </ConfirmMutation>
          </div>
        </div>
      )}
    </section>
  );
}
