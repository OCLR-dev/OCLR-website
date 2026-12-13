"use client";

import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { publicMappools } from "@/lib/mappool-reads";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import { MappoolView, type BanPickPoolStats } from "./mappool-view";
import competitionStyles from "./archive-competition.module.css";
import stageCards from "./player-participated-tournaments.module.css";

export type BanPickPool = Awaited<ReturnType<typeof publicMappools>>[number];
export type BanPickStatsByPool = Readonly<Record<string, BanPickPoolStats>>;

const stageLabels: Record<string, string> = {
  group: "GROUP STAGE",
  knockout: "Knockout",
  exhibition: "Exhibition",
};

/**
 * Round selector shared by the statistics views. It renders the same artwork
 * cards as the schedule page so every statistics tab uses one round control.
 */
export function StatisticsStageSelect({
  stages,
  artwork: stageArtwork = {},
  value,
  onChange,
}: {
  stages: string[];
  artwork?: Record<string, string[]>;
  value: string;
  onChange: (stage: string) => void;
}) {
  const tr = useAppTranslations();
  const artwork = useMemo(
    () => stages.map((id) => ({ id, artwork: stageArtwork[id] ?? [] })),
    [stages, stageArtwork],
  );
  const frames = useArchivePoolStageFrames(artwork);

  if (!stages.length) return null;
  return (
    <section className={competitionStyles.competition} aria-label={tr("Stage")}>
      <div
        className={`${stageCards.row} ${competitionStyles.stages}`}
        role="group"
        aria-label={tr("Stage")}
        data-filtered
      >
        {stages.map((id) => (
          <ArchivePoolStage
            key={id}
            name={tr(stageLabels[id] ?? id)}
            frame={frames.get(id)}
            current={value === id}
            onSelect={() => onChange(id)}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * Stage selector for the Ban & Pick statistics view. It keeps the same
 * rectangular cards as the schedule page; the staged content below is filled
 * in from the page that owns the edition data.
 */
export function StatisticsBanPick({
  stages,
  artwork: stageArtwork = {},
  pools = [],
  statsByPool = {},
}: {
  stages: string[];
  artwork?: Record<string, string[]>;
  pools?: BanPickPool[];
  statsByPool?: BanPickStatsByPool;
}) {
  const tr = useAppTranslations();
  const [phase, setPhase] = useState(stages[0] ?? "");
  const active = stages.includes(phase) ? phase : (stages[0] ?? "");
  const activePools = pools.filter((pool) => pool.stage === active);

  if (!stages.length) return null;
  return (
    <section
      className={competitionStyles.competition}
      aria-label={tr("Ban & Pick")}
    >
      <StatisticsStageSelect
        stages={stages}
        artwork={stageArtwork}
        value={active}
        onChange={setPhase}
      />
      {activePools.map((pool) => (
        <section key={pool.id} aria-label={pool.name}>
          <MappoolView
            pool={pool}
            headingLevel={4}
            minimal
            banPickStats={statsByPool[pool.id] ?? { matches: 0, maps: {} }}
          />
        </section>
      ))}
    </section>
  );
}
