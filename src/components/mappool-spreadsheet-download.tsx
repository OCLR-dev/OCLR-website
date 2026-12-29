"use client";

import styles from "./public-mappool-links.module.css";
import { useState } from "react";
import type { SheetData } from "write-excel-file/universal";
import { useAppTranslations } from "@/i18n/shared";
import { downloadBlob } from "@/lib/browser-download";
import { baseDifficulty } from "@/lib/difficulty-display";
import { compareMappoolSlots, slotLabel } from "@/lib/mappool-model";
import type { publicMappools } from "@/lib/mappool-reads";
import { MappoolActionIcon } from "./mappool-action-icon";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];

export function MappoolSpreadsheetDownload({
  slug,
  pool,
}: {
  slug: string;
  pool: Pick<Pool, "name" | "entries">;
}) {
  const tr = useAppTranslations();
  const [state, setState] = useState<"idle" | "downloading" | "failed">("idle");

  async function download() {
    if (state === "downloading") return;
    setState("downloading");
    try {
      const { default: writeSpreadsheet } =
        await import("write-excel-file/universal");
      const headers = [
        "Mod#",
        tr("Beatmap"),
        "BID",
        tr("Mapper"),
        tr("SR"),
        tr("BPM"),
        tr("Length (s)"),
        tr("CS"),
        tr("AR"),
        tr("OD"),
        tr("HP"),
        tr("Suggester"),
      ];
      const rows: SheetData = [
        headers.map((value) => ({ value, fontWeight: "bold" })),
        ...pool.entries.toSorted(compareMappoolSlots).map((entry) => {
          const { artist, title, difficulty, mapper } = entry.metadata;
          const song = artist ? `${artist} - ${title}` : title;
          const map = difficulty ? `${song} [${difficulty}]` : song;
          const { stars, bpm, duration, cs, ar, od, hp } = baseDifficulty(
            entry.metadata,
          );
          return [
            slotLabel(entry.category, entry.position),
            map,
            entry.beatmapId,
            mapper,
            stars,
            bpm,
            duration,
            cs,
            ar,
            od,
            hp,
            entry.suggester ?? "",
          ];
        }),
      ];
      const name = pool.name.replace(/[\p{Cc}<>:"/\\|?*]/gu, "-").trim();
      const file = await writeSpreadsheet(rows, {
        sheet: "Mappool",
        stickyRowsCount: 1,
        columns: [8, 64, 11, 24, 8, 9, 12, 8, 8, 8, 8, 18].map((width) => ({
          width,
        })),
      }).toBlob();
      downloadBlob(file, `oclr-${slug}-${name}.xlsx`);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <button
        className={`button secondary ${styles.link}`}
        type="button"
        aria-label={tr("Download spreadsheet")}
        aria-disabled={state === "downloading"}
        onClick={() => void download()}
      >
        <MappoolActionIcon kind="spreadsheet" />
        {tr("Spreadsheet")}
      </button>
      {state === "failed" && (
        <span role="status">{tr("Could not download the spreadsheet.")}</span>
      )}
    </>
  );
}
