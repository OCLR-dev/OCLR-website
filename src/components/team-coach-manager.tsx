"use client";
import { ReadOnlyFields } from "./staff-read-only";
import { useState, type FormEvent } from "react";
import { usePendingRefresh } from "./use-pending-refresh";
import { LoadingRegion } from "./loading-region";
import { useAppTranslations } from "@/i18n/shared";
import { PublicPlayerIdentity } from "./public-player-identity";
import { ConfirmDialog } from "./confirm-dialog";
import controls from "./compact-controls.module.css";
import styles from "./team-workspace.module.css";

export function TeamCoachManager({
  slug,
  version,
  teamId,
  coaches,
}: {
  slug: string;
  version: number;
  teamId: string;
  coaches: { osuId: number; username: string }[];
}) {
  const tr = useAppTranslations(),
    { refreshing, refresh } = usePendingRefresh();
  const [id, setId] = useState(""),
    [requestPending, setPending] = useState(false),
    [error, setError] = useState("");
  const coachNotice = tr(
    "Coaches do not occupy player slots or receive staff permissions. Coach identities follow roster publication; changes to a published roster are public immediately.",
  );
  const [notice, setNotice] = useState("");
  const pending = requestPending || refreshing;
  const [activeCoach, setActiveCoach] = useState<number | "add" | null>(null);
  const [removeId, setRemoveId] = useState<number | null>(null);
  const removing = coaches.find((coach) => coach.osuId === removeId);
  async function save(action: "add_coach" | "remove_coach", userId: number) {
    if (pending) return;
    setActiveCoach(action === "add_coach" ? "add" : userId);
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/tournaments/${slug}/teams`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: version,
          confirmed: true,
          command: { action, teamId, userId },
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        // Load the current version so a retry is not rejected as stale again.
        refresh();
        throw new Error(result.error);
      }
      setNotice(
        action === "add_coach" ? tr("Coach added.") : tr("Coach removed."),
      );
      if (action === "add_coach") setId("");
      refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The action could not be completed.",
      );
    } finally {
      setPending(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void save("add_coach", Number(id));
  }
  return (
    <ReadOnlyFields>
      <section
        className="form-stack team-coach-manager"
        aria-label={tr("Coaches")}
      >
        {pending && <LoadingRegion />}
        <div className={styles.drawerCardHead}>
          <h3>
            {tr("Coaches")} ({coaches.length})
          </h3>
        </div>
        <p className="small muted">{coachNotice}</p>
        {coaches.length > 0 && (
          <ul className={styles.coachList}>
            {coaches.map((c) => (
              <li className={styles.coachChip} key={c.osuId}>
                <PublicPlayerIdentity {...c} />
                <button
                  type="button"
                  className={`${controls.danger} ${controls.icon}`}
                  disabled={pending}
                  aria-busy={pending && activeCoach === c.osuId}
                  aria-label={tr("Remove coach {name}", { name: c.username })}
                  onClick={() => setRemoveId(c.osuId)}
                >
                  {pending && activeCoach === c.osuId ? "…" : "×"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {removing && (
          <ConfirmDialog
            open
            destructive
            title={tr("Remove coach {name}", { name: removing.username })}
            description={coachNotice}
            confirmLabel={tr("Remove coach")}
            onCancel={() => setRemoveId(null)}
            onConfirm={() => {
              setRemoveId(null);
              void save("remove_coach", removing.osuId);
            }}
          />
        )}
        <form className={styles.coachForm} onSubmit={submit}>
          <label className="field">
            <span>{tr("Coach osu! ID")}</span>
            <input
              required
              type="number"
              inputMode="numeric"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              value={id}
              disabled={pending}
              onChange={(e) => setId(e.target.value)}
            />
          </label>
          <button
            className={styles.primaryBtn}
            disabled={pending}
            aria-busy={pending && activeCoach === "add"}
            type="submit"
          >
            {pending && activeCoach === "add" ? tr("Adding…") : tr("Add coach")}
          </button>
        </form>
        {notice && (
          <p className="notice small" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="notice error-text" role="alert">
            {tr(error)}
          </p>
        )}
      </section>
    </ReadOnlyFields>
  );
}
