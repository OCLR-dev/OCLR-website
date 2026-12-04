"use client";
import styles from "./archive-competition.module.css";
import stageCards from "./player-participated-tournaments.module.css";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { BracketView } from "./bracket-view";
import { useAppTranslations } from "@/i18n/shared";
import type { BracketDisplay } from "@/lib/bracket-model";
import { useMemo, type ReactNode } from "react";

const EMPTY_ARTWORK = { group: [], knockout: [] };

export function ArchiveCompetition({
  bracket,
  teamUrls,
  captainIds,
  standings,
  finalStandings,
  stageArtwork = EMPTY_ARTWORK,
}: {
  stageArtwork?: { group: string[]; knockout: string[] };
  bracket: BracketDisplay | null;
  teamUrls: Record<string, string>;
  captainIds: ReadonlyMap<string, number>;
  standings?: ReactNode;
  finalStandings?: ReactNode;
}) {
  const tr = useAppTranslations();
  const phase = useUrlFragment() === "#knockout" ? "knockout" : "group";
  const stages = useMemo(
    () => [
      { id: "group", artwork: stageArtwork.group },
      { id: "knockout", artwork: stageArtwork.knockout },
    ],
    [stageArtwork],
  );
  const frames = useArchivePoolStageFrames(stages);
  const groups =
    bracket?.groups.filter((g) =>
      phase === "group" ? g.layout === "grid" : g.layout !== "grid",
    ) ?? [];
  return (
    <section className={`archive-competition ${styles.competition}`}>
      <div
        className={`${stageCards.row} ${styles.stages}`}
        role="group"
        aria-label={tr("Stage")}
        data-filtered
      >
        {stages.map((stage) => (
          <ArchivePoolStage
            key={stage.id}
            name={stage.id === "group" ? tr("GROUP STAGE") : tr("Knockout")}
            frame={frames.get(stage.id)}
            current={phase === stage.id}
            onSelect={() => selectFragment(`#${stage.id}`)}
          />
        ))}
      </div>
      {bracket && groups.length ? (
        <BracketView
          hideGroupTabs={phase === "knockout"}
          key={phase}
          bracket={{ ...bracket, groups }}
          teamUrls={teamUrls}
          captainIds={captainIds}
        />
      ) : (
        <p className="muted">{tr("No recorded matches.")}</p>
      )}
      {phase === "group" && standings}
      {finalStandings}
    </section>
  );
}
