"use client";

import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { copyTableToClipboard } from "@/lib/clipboard";
import {
  formatBeatmapNumber,
  type DifficultyValues,
} from "@/lib/mappool-model";
import { ResponsiveTable } from "./responsive-table";
import styles from "./public-mappools.module.css";

type Entry = {
  id: string;
  slot: string;
  title: string | null;
  artist?: string | null;
  difficulty?: string | null;
  mapper: string | null;
  beatmapId: number | null;
  values: DifficultyValues;
};

const statKeys = ["stars", "bpm", "duration", "cs", "ar", "od", "hp"] as const;

function mapText({ title, artist, difficulty }: Entry) {
  if (!title) return "";
  const song = artist ? `${artist} - ${title}` : title;
  return difficulty ? `${song} [${difficulty}]` : song;
}

export function MappoolSpreadsheet({
  name,
  entries,
}: {
  name: string;
  entries: Entry[];
}) {
  const tr = useAppTranslations();
  const table = useRef<HTMLTableElement>(null);
  const [copyState, setCopyState] = useState<
    "idle" | "copying" | "copied" | "failed"
  >("idle");

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function copyTable() {
    if (!table.current || copyState === "copying") return;
    setCopyState("copying");
    try {
      await copyTableToClipboard(table.current);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  const columns = [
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
  ];

  return (
    <div className={styles.spreadsheet}>
      <div className={styles.spreadsheetActions}>
        <button
          className="secondary"
          type="button"
          aria-disabled={copyState === "copying"}
          onClick={() => void copyTable()}
        >
          {tr("Copy table")}
        </button>
        <span role="status">
          {copyState === "copied" && tr("Copied")}
          {copyState === "failed" && tr("Could not copy the table.")}
        </span>
      </div>
      <ResponsiveTable
        ref={table}
        scrollLabel={tr("Spreadsheet")}
        aria-label={name}
      >
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <th scope="row">{entry.slot}</th>
              <td>{mapText(entry)}</td>
              <td>{entry.beatmapId}</td>
              <td>{entry.mapper}</td>
              {statKeys.map((key) => (
                <td key={key}>
                  {entry.values[key] === null
                    ? null
                    : formatBeatmapNumber(entry.values[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </ResponsiveTable>
    </div>
  );
}
