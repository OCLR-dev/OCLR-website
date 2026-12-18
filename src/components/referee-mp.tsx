"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { refereeMpIssueLabel } from "@/i18n/referee";
import { useAppTranslations } from "@/i18n/shared";
import type { RefereeWorkspace } from "@/lib/referee-workspace";
import type { RefereeMpView } from "@/lib/referee-mp";
import styles from "./referee-panel.module.css";

export type RefereeMpStatus = Pick<RefereeMpView, "binding"> & {
  outcomeSources?: RefereeMpView["outcomeSources"];
  sourceRevision?: number;
  error: boolean;
};

async function request(
  endpoint: string,
  command: Record<string, unknown>,
  signal?: AbortSignal,
  local = false,
): Promise<RefereeMpView> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(local ? { "X-OCLR-IRC-Transport": "local" } : {}),
    },
    body: JSON.stringify(command),
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw Error();
  return response.json();
}

export function RefereeMp({
  endpoint,
  disabled,
  local = false,
  roomId,
  status,
  setStatus,
  onWorkspace,
  children,
}: {
  endpoint: string;
  disabled: boolean;
  local?: boolean;
  roomId: number | null;
  status: RefereeMpStatus;
  setStatus: Dispatch<SetStateAction<RefereeMpStatus>>;
  onWorkspace: (w: RefereeWorkspace, localScoreEvents?: string[]) => void;
  children: (control: ReactNode, feedback: ReactNode) => ReactNode;
}) {
  const tr = useAppTranslations();
  const { binding, error } = status;
  const [busy, setBusy] = useState(false);
  const current = useRef({ onWorkspace, disabled });
  const flight = useRef(false);
  const manual = useRef(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => ++generation.current, []);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    current.current = { onWorkspace, disabled };
  }, [onWorkspace, disabled]);
  useEffect(() => {
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      if (stopped) return;
      if (flight.current || manual.current || current.current.disabled) {
        timer = setTimeout(poll, 2000);
        return;
      }
      flight.current = true;
      const run = generation.current;
      let delay = 30000;
      try {
        let result = await request(
          endpoint,
          { action: "status" },
          controller.signal,
        );
        if (stopped || run !== generation.current || current.current.disabled)
          return;
        if (
          roomId &&
          (!result.binding ||
            (result.binding.enabled && result.binding.matchId !== roomId))
        ) {
          result = await request(
            endpoint,
            {
              ...(local
                ? { action: "bind", match: String(roomId) }
                : { action: "bind_room", expectedRoomId: roomId }),
              expectedRevision: result.binding?.revision ?? 0,
              expectedSessionRevision: result.workspace.session?.revision ?? 0,
              dependencyFingerprint: result.workspace.dependencyFingerprint,
            },
            controller.signal,
          );
        }
        if (stopped || run !== generation.current || current.current.disabled)
          return;
        if (
          result.binding?.enabled &&
          roomId &&
          result.binding.matchId === roomId &&
          Date.parse(result.binding.nextPollAt) <= Date.now()
        ) {
          result = await request(
            endpoint,
            {
              action: "sync",
              expectedRevision: result.binding.revision,
              ...(local ? {} : { expectedRoomId: roomId }),
            },
            controller.signal,
            local,
          );
        }
        if (stopped || run !== generation.current) return;
        setStatus({
          binding: result.binding,
          outcomeSources: result.outcomeSources,
          sourceRevision: result.outcomeSources
            ? (result.workspace.session?.revision ?? 0)
            : undefined,
          error: false,
        });
        current.current.onWorkspace(result.workspace, result.localScoreEvents);
        if (result.binding?.enabled)
          delay = Math.max(
            3000,
            Date.parse(result.binding.nextPollAt) - Date.now(),
          );
      } catch {
        if (!stopped && run === generation.current) {
          setStatus((previous) => ({ ...previous, error: true }));
          delay = 60000;
        }
      } finally {
        flight.current = false;
        if (!stopped)
          timer = setTimeout(
            poll,
            document.hidden ? 60000 : Math.min(60000, delay),
          );
      }
    }
    void poll();
    return () => {
      stopped = true;
      invalidate();
      controller.abort();
      clearTimeout(timer);
    };
  }, [endpoint, refresh, roomId, local, invalidate, setStatus]);
  async function change() {
    if (manual.current || disabled) return;
    const enable = !binding?.enabled;
    if (enable && !roomId) return;
    manual.current = true;
    const run = invalidate();
    setBusy(true);
    setStatus((previous) => ({ ...previous, error: false }));
    try {
      let result = await request(endpoint, { action: "status" });
      // A room change cancels starting an obsolete room, but an explicit stop
      // must still disable this fixture's binding.
      if (enable && run !== generation.current) return;
      if (
        enable &&
        (!result.binding?.enabled || result.binding.matchId !== roomId)
      ) {
        result = await request(endpoint, {
          ...(local
            ? { action: "bind", match: String(roomId) }
            : { action: "bind_room", expectedRoomId: roomId }),
          expectedRevision: result.binding?.revision ?? 0,
          expectedSessionRevision: result.workspace.session?.revision ?? 0,
          dependencyFingerprint: result.workspace.dependencyFingerprint,
        });
      } else if (!enable && result.binding?.enabled) {
        result = await request(endpoint, {
          action: "unbind",
          expectedRevision: result.binding.revision,
        });
      }
      if (run !== generation.current) return;
      setStatus({
        binding: result.binding,
        outcomeSources: result.outcomeSources,
        sourceRevision: result.outcomeSources
          ? (result.workspace.session?.revision ?? 0)
          : undefined,
        error: false,
      });
      current.current.onWorkspace(result.workspace, result.localScoreEvents);
      setRefresh((n) => n + 1);
    } catch {
      if (run === generation.current) {
        setStatus((previous) => ({ ...previous, error: true }));
        setRefresh((n) => n + 1);
      }
    } finally {
      manual.current = false;
      setBusy(false);
    }
  }
  const control = (
    <button
      type="button"
      className={`secondary ${styles.mpSyncToggle}`}
      aria-pressed={Boolean(binding?.enabled)}
      title={
        binding?.enabled
          ? tr("Stop MP sync")
          : !roomId
            ? tr("Connect the local IRC app to this fixture first.")
            : tr("Automatic sync")
      }
      disabled={disabled || busy || (!binding?.enabled && !roomId)}
      onClick={() => void change()}
    >
      {binding?.enabled && (
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m3 8 3 3 7-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {busy ? tr("Saving…") : tr("Automatic sync")}
    </button>
  );
  const feedback = (
    <div className={styles.mpSync}>
      <div className={styles.mpSyncActions}>
        {!!roomId && (
          <a
            href={`https://osu.ppy.sh/community/matches/${roomId}`}
            target="_blank"
            rel="noreferrer"
          >
            MP {roomId}
          </a>
        )}
        {binding?.lastCheckedAt && binding.matchId === roomId && (
          <span className="small muted">
            {tr("Last checked: {time}", {
              time: new Date(binding.lastCheckedAt).toLocaleTimeString(),
            })}
          </span>
        )}
      </div>
      {(error || binding?.error === "provider") && (
        <p role="alert">
          {tr(
            "MP sync is unavailable. Check the link or connection; saved results are retained.",
          )}
        </p>
      )}
      {binding?.error === "dependencies" && (
        <p role="alert">
          {tr(
            "Refresh the referee workspace and resolve its readiness issues first.",
          )}
        </p>
      )}
      {!!binding?.issues.length && (
        <details
          open
          key={JSON.stringify(binding.issues)}
          className={styles.mpIssueDrawer}
        >
          <summary>
            <span>
              {tr("Manual review required: {count}", {
                count: binding.issueCount,
              })}
            </span>
          </summary>
          <div className={styles.mpIssueBody}>
            <div className={styles.mpIssueBar}>
              <a
                className={styles.mpIssueJumpBtn}
                href="#referee-record-editor"
              >
                {tr("Review referee records")} ↓
              </a>
            </div>
            <ul
              className={styles.mpIssueList}
              tabIndex={0}
              aria-label={tr("Manual review required: {count}", {
                count: binding.issueCount,
              })}
            >
              {binding.issues.map((issue, index) => (
                <li key={index} className={styles.mpIssueRow}>
                  <span className={styles.mpCodeChip}>
                    {issue.gameId ? `Game ${issue.gameId}` : "MP"}
                  </span>
                  {issue.beatmapId && (
                    <span className={styles.mpCodeChip}>
                      {`BID ${issue.beatmapId}`}
                    </span>
                  )}
                  <span>{refereeMpIssueLabel(tr, issue.reason)}</span>
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </div>
  );
  return children(
    control,
    roomId || error || binding?.error || binding?.issues.length
      ? feedback
      : null,
  );
}
