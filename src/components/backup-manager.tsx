"use client";
import { useEffect, useRef, useState } from "react";
import { useFormatter } from "next-intl";
import { SheetIcon } from "./sheet-icon";
import styles from "./backup-manager.module.css";
import { useAppTranslations } from "@/i18n/shared";
import type { BackupAction } from "@/lib/admin-operations-write-contracts";
type Job = {
  id: string;
  state: string;
  action: string;
  target?: string;
  createdAt: string;
  manifest?: {
    createdAt: string;
    source: string;
    release: string;
    schema: string;
    mediaHash?: string;
  };
};
export function BackupManager() {
  const tr = useAppTranslations(),
    [jobs, setJobs] = useState<Job[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [serviceCode, setServiceCode] = useState("loading"),
    [selected, setSelected] = useState<Job | null>(null),
    [confirmation, setConfirmation] = useState("");
  const format = useFormatter();
  const uploadInput = useRef<HTMLInputElement>(null);

  function statusLabel(value: string) {
    switch (value) {
      case "queued":
        return tr("Queued");
      case "running":
        return tr("Running");
      case "validated":
        return tr("Validated");
      case "completed":
        return tr("Completed");
      case "failed":
        return tr("Failed");
      default:
        return value;
    }
  }

  const unavailable = tr("Backup service is unavailable.");
  const serviceMessage =
    serviceCode === "not_configured"
      ? tr(
          "The backup operator has not been configured. Ask the server operator to complete the one-time installation.",
        )
      : serviceCode === "rejected"
        ? tr(
            "The backup operator rejected the connection. Ask the server operator to check the database target and configuration.",
          )
        : serviceCode === "loading"
          ? tr("Checking backup service.")
          : unavailable;
  useEffect(() => {
    let active = true;
    let loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const r = await fetch("/api/admin/backups", { cache: "no-store" });
        if (!r.ok) {
          const failure = await r.json().catch(() => ({}));
          if (active) {
            setReady(false);
            setServiceCode(failure.code || "unreachable");
          }
          return;
        }
        const data = await r.json();
        if (!Array.isArray(data)) throw Error();
        if (active) {
          setJobs(
            data.sort(
              (a: Job, b: Job) =>
                Date.parse(b.createdAt) - Date.parse(a.createdAt),
            ),
          );
          setReady(true);
          setServiceCode("");
        }
      } catch {
        if (active) {
          setReady(false);
          setServiceCode("unreachable");
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function submit(action: BackupAction, file?: File, source?: string) {
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({ action });
      if (source) {
        query.set("source", source);
        query.set("confirm", confirmation);
      }
      const response = await fetch("/api/admin/backups?" + query, {
        method: "POST",
        body: file,
      });
      if (!response.ok) throw Error();
      setSelected(null);
      setConfirmation("");
    } catch {
      setError(tr("Backup request could not be completed."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={`panel ${styles.manager}`}>
      <div className={styles.notice}>
        <SheetIcon kind="shield" />
        <p>
          {tr(
            "Backups contain private site data. Restore replaces the entire database and signs everyone out. All staff grants require reauthorization. Matching media files are required separately.",
          )}
        </p>
      </div>
      <div className={styles.toolbar}>
        <button
          type="button"
          className="button"
          disabled={busy || !ready}
          onClick={() => void submit("backup")}
        >
          <SheetIcon kind="save" />
          {tr("Create backup")}
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={busy || !ready}
          onClick={() => uploadInput.current?.click()}
        >
          <SheetIcon kind="upload" />
          {tr("Upload backup for validation")}
        </button>
        <input
          hidden
          ref={uploadInput}
          type="file"
          accept=".oclr"
          aria-label={tr("Upload backup for validation")}
          disabled={busy || !ready}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void submit("import", file);
            e.target.value = "";
          }}
        />
      </div>
      {!ready && serviceCode === "loading" && (
        <div
          className={styles.history}
          role="status"
          aria-label={serviceMessage}
        >
          <span className="sr-only">{serviceMessage}</span>
          <ul className={styles.jobs} aria-hidden="true">
            {[0, 1].map((index) => (
              <li key={index} className={styles.job}>
                <div className={styles.details}>
                  <span className={`${styles.skel} ${styles.skelTitle}`} />
                  <span className={`${styles.skel} ${styles.skelMeta}`} />
                  <span className={`${styles.skel} ${styles.skelId}`} />
                </div>
                <span className={`${styles.skel} ${styles.skelBtn}`} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {!ready && serviceCode !== "loading" && (
        <p role="alert">{serviceMessage}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {(ready || jobs.length > 0) && (
        <div className={styles.history}>
          <h2 className={styles.heading}>{tr("Backup history")}</h2>
          {jobs.length === 0 ? (
            <p className={styles.empty}>{tr("No backup jobs yet.")}</p>
          ) : (
            <ul className={styles.jobs} role="list">
              {jobs.map((job) => (
                <li key={job.id} className={styles.job}>
                  <div className={styles.details}>
                    <div className={styles.summary}>
                      <strong>
                        {job.action === "import"
                          ? tr("Upload backup for validation")
                          : job.action === "restore"
                            ? tr("Confirm restore")
                            : tr("Create backup")}
                      </strong>
                      <span className={styles.status} data-state={job.state}>
                        {statusLabel(job.state)}
                      </span>
                    </div>
                    <time dateTime={job.createdAt} title={job.createdAt}>
                      {format.dateTime(new Date(job.createdAt), {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        timeZone: "UTC",
                      })}
                      {" (UTC)"}
                    </time>
                    <code className={styles.id}>{job.id}</code>
                  </div>
                  {job.state === "completed" && (
                    <a
                      className={`button secondary ${styles.rowAction}`}
                      href={"/api/admin/backups?download=" + job.id}
                    >
                      <SheetIcon kind="download" />
                      {tr("Download backup")}
                    </a>
                  )}
                  {job.state === "validated" && (
                    <button
                      type="button"
                      className={`button secondary ${styles.rowAction}`}
                      onClick={() => {
                        setConfirmation("");
                        setSelected(job);
                      }}
                    >
                      {tr("Review restore")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {selected && (
        <section className={styles.restore}>
          <div className={styles.restoreHeader}>
            <h2>{tr("Confirm full database restore")}</h2>
          </div>
          <div className={styles.restoreMeta}>
            <p>
              {selected.manifest?.source} · {selected.manifest?.createdAt}
            </p>
            {selected.target && <p className="small">{selected.target}</p>}
            {selected.manifest?.release && (
              <p className="small">{selected.manifest.release}</p>
            )}
            {selected.manifest?.schema && (
              <p className="small" style={{ overflowWrap: "anywhere" }}>
                {selected.manifest.schema}
              </p>
            )}
          </div>
          <p className={styles.restorePrompt}>
            {tr(
              "The service will stop during restore. Type REPLACE to confirm replacement of the current database.",
            )}
          </p>
          <input
            aria-label="REPLACE"
            className={styles.restoreInput}
            placeholder="REPLACE"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            autoComplete="off"
          />
          <div className={styles.restoreActions}>
            <button
              type="button"
              className={`button secondary ${styles.cancelBtn}`}
              onClick={() => {
                setConfirmation("");
                setSelected(null);
              }}
            >
              {tr("Cancel")}
            </button>
            <button
              type="button"
              className={`button ${styles.dangerBtn}`}
              disabled={busy || !ready || confirmation !== "REPLACE"}
              onClick={() => void submit("restore", undefined, selected.id)}
            >
              {tr("Replace database with backup")}
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
