"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { Edition } from "@/lib/editions";
import { legacyStreamerRooms } from "@/lib/streamer-channels";
import { streamerRoomsSchema } from "@/lib/streamer-room-model";
import controls from "./compact-controls.module.css";
import styles from "./streamer-rooms-editor.module.css";

function initialRooms(edition: Edition) {
  return (edition.streamerRooms ?? legacyStreamerRooms(edition.slug)).map(
    ({ osuId, url }, key) => ({
      key,
      id: String(osuId),
      url,
    }),
  );
}

export function useStreamerRooms(edition: Edition) {
  const saved = JSON.stringify([edition.slug, edition.streamerRooms]);
  const [baseline, setBaseline] = useState(saved);
  const [rows, setRows] = useState(() => initialRooms(edition));
  if (baseline !== saved) {
    setBaseline(saved);
    setRows(initialRooms(edition));
  }
  const parsed = streamerRoomsSchema.safeParse(
    rows.map(({ id, url }) => ({
      osuId: /^[1-9]\d*$/.test(id) ? Number(id) : 0,
      url,
    })),
  );
  return {
    rows,
    setRows,
    valid: parsed.success,
    archived: Boolean(edition.archive),
    fields:
      !edition.archive &&
      parsed.success &&
      JSON.stringify(rows) !== JSON.stringify(initialRooms(edition))
        ? { streamerRooms: parsed.data }
        : {},
  };
}

export function StreamerRoomsEditor({
  rows,
  setRows,
  valid,
  archived,
}: ReturnType<typeof useStreamerRooms>) {
  const tr = useAppTranslations();
  if (archived) return null;
  return (
    <fieldset className={`settings-card form-stack ${controls.fields}`}>
      <legend>{tr("Public stream rooms")}</legend>
      {rows.map(({ key, id, url }, i) => (
        <div className={styles.row} key={key}>
          <label className="field">
            <span>{tr("osu! ID")}</span>
            <input
              inputMode="numeric"
              value={id}
              onChange={(e) =>
                setRows(
                  rows.map((row) =>
                    row.key === key ? { ...row, id: e.target.value } : row,
                  ),
                )
              }
            />
          </label>
          <label className="field">
            <span>{tr("Stream URL")}</span>
            <input
              type="url"
              placeholder="https://"
              value={url}
              maxLength={2048}
              onChange={(e) =>
                setRows(
                  rows.map((row) =>
                    row.key === key ? { ...row, url: e.target.value } : row,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            className={`${controls.danger} ${controls.icon}`}
            aria-label={tr("Remove stream room {number}", { number: i + 1 })}
            onClick={() => setRows(rows.filter((row) => row.key !== key))}
          >
            ×
          </button>
        </div>
      ))}
      {!valid && (
        <p role="alert">
          {tr("Enter a unique osu! ID and a public HTTPS URL for each room.")}
        </p>
      )}
      <div>
        <button
          type="button"
          className={controls.secondary}
          disabled={rows.length >= 128}
          onClick={() =>
            setRows([
              ...rows,
              { key: (rows.at(-1)?.key ?? -1) + 1, id: "", url: "" },
            ])
          }
        >
          {tr("Add stream room")}
        </button>
      </div>
    </fieldset>
  );
}
