"use client";

import Link from "next/link";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { statisticsFixtures } from "@/lib/archive-statistics-model";
import type { HistoricalArchive } from "@/lib/historical-archive";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./archive-maintenance.module.css";

export function ArchiveMpLink({
  archive,
  revision,
}: {
  archive: HistoricalArchive;
  revision: number;
}) {
  const tr = useAppTranslations();
  const [fixtureId, setFixtureId] = useState("");
  const [match, setMatch] = useState("");
  const [savedFixture, setSavedFixture] = useState("");
  const fixtures = statisticsFixtures(archive);
  const fixture = fixtures.find((f) => f.id === fixtureId);
  const teamNames = new Map(archive.teams.map((t) => [t.id, t.name]));
  const describe = (f: (typeof fixtures)[number]) =>
    `${f.stage} · ${f.label} · ${teamNames.get(f.teamA)} vs ${teamNames.get(f.teamB)}`;
  if (!fixtures.length) return null;
  return (
    <details className={styles.drawer}>
      <summary>{tr("Add historical MP link")}</summary>
      <div className={styles.body}>
        <label className="field">
          <span>{tr("Historical match")}</span>
          <select
            value={fixtureId}
            onChange={(e) => setFixtureId(e.target.value)}
          >
            <option value="">{tr("Select a match")}</option>
            {fixtures.map((f) => (
              <option key={f.id} value={f.id}>
                {describe(f)}
              </option>
            ))}
          </select>
        </label>
        {!!fixture?.mpUrls.length && (
          <ul className={styles.mpList}>
            {fixture.mpUrls.map((url) => (
              <li key={url}>
                <a href={url}>{url}</a>
              </li>
            ))}
          </ul>
        )}
        <label className="field">
          <span>{tr("osu! MP link or match ID")}</span>
          <input
            value={match}
            maxLength={200}
            onChange={(e) => setMatch(e.target.value)}
          />
        </label>
        <div className={styles.footer}>
          {savedFixture === fixtureId && fixture ? (
            <p role="status" className={styles.statusNote}>
              {tr("MP link saved.")}{" "}
              <Link
                href={`/admin/tournaments/${archive.editionSlug}/statistics`}
              >
                {tr("Review statistics")}
              </Link>
            </p>
          ) : (
            <span />
          )}
          <ConfirmMutation
            className={styles.primaryBtn}
            label={tr("Add historical MP link")}
            title={tr("Add historical MP link")}
            description={tr(
              "Save this lobby on the selected match. Then import and review its games in the statistics manager.",
            )}
            url={`/api/admin/tournaments/${archive.editionSlug}`}
            payload={{
              action: "append-archive-mp",
              fixtureId,
              match: match.trim(),
              expectedRevision: revision,
              confirmed: true,
            }}
            disabled={!fixture || !match.trim()}
            onSuccess={() => {
              setSavedFixture(fixtureId);
              setMatch("");
            }}
          >
            <p>{fixture && describe(fixture)}</p>
            <p>{match.trim()}</p>
          </ConfirmMutation>
        </div>
      </div>
    </details>
  );
}
