import type { HistoricalMapSource } from "@/lib/exhibition-pools";
import { InfoNote } from "@/components/info-note";
import { useAppTranslations } from "@/i18n/shared";
import {
  baseDifficulty,
  effectiveDifficulty,
  previewConfigurations,
} from "@/lib/difficulty-display";
import type {
  BeatmapAttributes,
  BeatmapMetadata,
  MappoolCategory,
} from "@/lib/mappool-model";
import { mappoolDisplayName } from "@/lib/mappool-label";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
} from "@/lib/mappool-model";
import { BeatmapCover } from "./beatmap-cover";
function AdjustedBeatmapDetails({
  metadata,
  attributes,
}: {
  metadata: BeatmapMetadata;
  attributes: BeatmapAttributes;
}) {
  const tr = useAppTranslations();
  const values = effectiveDifficulty(baseDifficulty(metadata), attributes);
  const official = Object.entries(attributes.values);

  return (
    <div className="small beatmap-adjusted">
      <p>
        {attributes.configuration} · {formatBeatmapNumber(attributes.stars, 2)}{" "}
        {tr(" ★ official adjusted ·")} {attributes.ruleset}
        {attributes.maxCombo !== null
          ? tr(" · {value0} max combo", { value0: attributes.maxCombo })
          : ""}
      </p>
      <p>
        {formatBeatmapNumber(values.bpm)} {tr(" BPM")} ·{" "}
        {formatBeatmapDuration(values.duration)}
        {attributes.ruleset === "osu" && (
          <>
            {" · "}
            {tr("AR")} {formatBeatmapNumber(values.ar)}
            {" · "}
            {tr("OD")} {formatBeatmapNumber(values.od)}
            {" · "}
            {tr("CS")} {formatBeatmapNumber(values.cs)}
            {" · "}
            {tr("HP")} {formatBeatmapNumber(values.hp)}
          </>
        )}
      </p>
      {official.length > 0 && (
        <p className="muted">
          {tr("Official ruleset attributes")}
          {official.map(([key, value]) => (
            <span className="ml-1 inline-block" key={key}>
              {" · "}
              {key.replaceAll("_", " ")} {Number(value.toFixed(3))}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

export function BeatmapDetails({
  beatmapId,
  metadata: m,
  label,
  category,
  fetchedAt,
  source,
  showBeatmapId = false,
}: {
  beatmapId: number;
  metadata: BeatmapMetadata;
  label?: string;
  category?: MappoolCategory;
  fetchedAt?: string;
  source?: HistoricalMapSource | null;
  showBeatmapId?: boolean;
}) {
  const tr = useAppTranslations();
  const fmVariants =
    category === "FM"
      ? previewConfigurations(category).flatMap((configuration) => {
          const variant = m.difficultySnapshot?.variants[configuration];
          return variant ? [variant] : [];
        })
      : [];
  const adjusted = fmVariants.length
    ? fmVariants
    : m.attributes
      ? [m.attributes]
      : [];

  return (
    <div className="beatmap-row">
      <BeatmapCover key={m.setId} setId={m.setId} />
      <div className="beatmap-copy">
        {source && (
          <p className="muted small">
            {tr("Historical source")}: {source.editionName} ·{" "}
            {mappoolDisplayName(tr, source.poolName, source.poolId)} ·{" "}
            {source.slot}
          </p>
        )}
        {label && <span className="badge">{label}</span>}
        <h3>
          <a
            className="text-link"
            href={`https://osu.ppy.sh/beatmaps/${beatmapId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="beatmap-artist">{m.artist} — </span>
            {m.title} ↗
          </a>
        </h3>
        <p className="muted small beatmap-meta">
          <span className="beatmap-difficulty-name">{m.difficulty}</span>
          {tr(" · mapped by ")}
          {m.mapper}
          {showBeatmapId && (
            <span className="ml-1 inline-block beatmap-bid">
              {" · "}
              {tr("BID")} {beatmapId}
            </span>
          )}
        </p>
        <p className="small beatmap-stats">
          <span className="beatmap-stat-stars">
            <strong>{formatBeatmapNumber(m.stars, 2)}</strong> {tr(" ★ base")}
          </span>{" "}
          <span className="beatmap-stat-bpm">
            {formatBeatmapNumber(m.bpm)} {tr(" BPM")}
          </span>{" "}
          <span className="beatmap-stat-duration">
            {formatBeatmapDuration(m.duration)}
          </span>
        </p>
        {(m.ar !== undefined ||
          m.od !== undefined ||
          m.cs !== undefined ||
          m.hp !== undefined) && (
          <p className="small muted beatmap-parameters">
            {tr("Base AR ")}
            {formatBeatmapNumber(m.ar)} {tr(" · OD ")}
            {formatBeatmapNumber(m.od)} {tr("· CS ")}
            {formatBeatmapNumber(m.cs)} {tr(" · HP ")}
            {formatBeatmapNumber(m.hp)}
          </p>
        )}
        {adjusted.length
          ? adjusted.map((attributes) => (
              <AdjustedBeatmapDetails
                key={attributes.configuration}
                metadata={m}
                attributes={attributes}
              />
            ))
          : category &&
            category !== "NM" && (
              <p className="muted small beatmap-adjusted">
                {tr("Mod-adjusted difficulty:")}{" "}
                {category === "FM" || category === "TB"
                  ? tr("Variable")
                  : tr("Not calculated")}
                .
              </p>
            )}
        {fetchedAt && (
          <InfoNote>
            <p className="muted small">
              {tr("Official osu! API · Beatmap ")}
              {beatmapId} {tr(" / Set ")}
              {m.setId} {tr(" · Fetched")}{" "}
              <time dateTime={fetchedAt}>
                {new Date(fetchedAt)
                  .toISOString()
                  .replace("T", " ")
                  .slice(0, 19)}{" "}
                UTC
              </time>
            </p>
          </InfoNote>
        )}
      </div>
    </div>
  );
}
