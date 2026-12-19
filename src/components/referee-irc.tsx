"use client";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { RefereeIrcBrowserView } from "@/lib/referee-irc-browser-contract";
import type { RefereeWorkspace } from "@/lib/referee-workspace";
import { refereeMessage } from "@/i18n/referee";
import {
  IrcTransportError,
  LocalIrcClient,
  type LocalIrcView,
  type IrcMode,
} from "@/lib/referee-local-irc";
import { desktopLaunchUrl, desktopRoomJoinUrl } from "@/lib/desktop-launch";
import {
  classifyIrcText,
  deriveWebsiteIrcFlowStatus,
  REFEREE_COMMAND_LEGEND,
} from "@/lib/referee-command-highlight";
import { InfoPopover } from "./info-popover";
import styles from "./referee-panel.module.css";

type QueueRequest = {
  action: "queue";
  requestKey: string;
  text: string;
  forceFromCommandId?: string;
};
const retryDelay = 3000;
const httpRetryable = (status: number) => status >= 500 || status === 429;
const retryable = (error: unknown) =>
  error instanceof IrcTransportError ||
  error instanceof TypeError ||
  (error instanceof DOMException && error.name === "TimeoutError");

export function RefereeIrc({
  id,
  composerRef,
  mode = "local",
  onMode,
  workspace,
  subject,
  syncEvents = [],
  onSynced,
  draft,
  fixtureId,
  simulation,
  disabled,
  matchComplete,
  startSeconds,
  timers,
  selectedMods,
  recordedSelectionLabel,
  onChange,
  onPrepare,
  onConfirm,
  endpoint,
  onWorkspace,
  onQueued,
  onConfirmed,
  onRoomChange,
}: {
  id?: string;
  composerRef?: Ref<HTMLFormElement>;
  mode?: IrcMode | null;
  onMode?: (mode: IrcMode) => void;
  workspace?: RefereeWorkspace;
  subject?: number;
  syncEvents?: readonly { id: string; text: string; roomId?: number }[];
  onSynced?: (eventId: string) => void;
  draft: string;
  fixtureId: string;
  simulation: boolean;
  disabled: boolean;
  matchComplete: boolean;
  startSeconds: number | null;
  timers: readonly (number | null | undefined)[];
  selectedMods: string | null;
  recordedSelectionLabel: string | null;
  onChange: (text: string) => void;
  onPrepare: (text: string) => void;
  onConfirm: () => Promise<boolean>;
  endpoint: string;
  onWorkspace: (workspace: RefereeWorkspace) => void;
  onQueued: () => void;
  onConfirmed: (commands: string[]) => void;
  onRoomChange?: (roomId: number | null) => void;
}) {
  const tr = useAppTranslations();
  const helpId = useId();
  const bodyId = useId();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [seenDraft, setSeenDraft] = useState(draft);
  if (draft !== seenDraft) {
    setSeenDraft(draft);
    if (draft.trim()) setMobileOpen(true);
  }
  const connectionChanged = tr(
    "The IRC connection changed. Check the command in OCLR IRC before sending again.",
  );
  const [history, setHistory] = useState<
    { text: string; time: string; selection: string | null }[]
  >([]);
  const [relay, setRelay] = useState<RefereeIrcBrowserView | null>(null),
    [sending, setSending] = useState(false),
    [error, setError] = useState<
      "load" | "send" | "uncertain" | { detail: string } | null
    >(null);
  const [retry, setRetry] = useState<QueueRequest | null>(null);
  const retryScope = useRef<string | undefined>(undefined);
  const retryAt = useRef(0);
  const inFlight = useRef(false),
    log = useRef<HTMLDivElement>(null);
  const commandStatus = useRef<HTMLDetailsElement>(null);
  const followingLog = useRef(true);
  const [paused, setPaused] = useState(false);
  const [pairFailed, setPairFailed] = useState(false);
  const local = useRef<LocalIrcClient | null>(null);
  const localWorkspace = useRef(workspace);
  localWorkspace.current = workspace;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [startRecords, setStartRecords] = useState<
    Record<string, "saving" | "saved" | "failed">
  >({});
  const recordedStarts = useRef(new Set<string>());
  const latestMessage = relay?.messages.at(-1)?.id;
  useEffect(() => {
    const pane = log.current;
    if (pane && followingLog.current) pane.scrollTop = pane.scrollHeight;
  }, [latestMessage, history.length, mobileOpen]);
  const seenCommands = useRef(new Set<string>());
  useEffect(() => {
    const commands = relay?.commands ?? [];
    const latest = commands.at(-1);
    if (!latest) return;
    const isNew = !seenCommands.current.has(latest.id);
    // Retain recent IDs across failed or stale polls without growing forever.
    const recent = new Set([
      ...seenCommands.current,
      ...commands.map((command) => command.id),
    ]);
    seenCommands.current = new Set([...recent].slice(-100));
    if (!isNew) return;
    if (commandStatus.current) commandStatus.current.open = true;
    const pane = log.current;
    pane?.scrollTo({ top: pane.scrollHeight, behavior: "auto" });
  }, [relay?.commands]);
  const callbacks = useRef({ onWorkspace, onConfirmed, onRoomChange });
  const appliedMutation = useRef(0);
  useEffect(() => {
    callbacks.current = { onWorkspace, onConfirmed, onRoomChange };
  }, [onWorkspace, onConfirmed, onRoomChange]);
  function applyView(view: RefereeIrcBrowserView) {
    // An earlier poll must not replace a successful command or disconnect response.
    appliedMutation.current++;
    setRelay(view);
    callbacks.current.onRoomChange?.(
      view.connection &&
        view.connection.status !== "revoked" &&
        view.connection.roomId > 0
        ? view.connection.roomId
        : null,
    );
    callbacks.current.onWorkspace(view.workspace);
    callbacks.current.onConfirmed(
      view.commands.filter((c) => c.status === "confirmed").map((c) => c.text),
    );
  }
  useEffect(() => {
    if (simulation || mode !== "local" || !subject || paused) return;
    let active = true,
      reconnect: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const startTimers = new Set<ReturnType<typeof setTimeout>>();
    const writingStarts = new Set<string>();
    const workspaceEndpoint = endpoint.replace(/\/irc$/, "");
    function recordStatus(id: string, status: "saving" | "saved" | "failed") {
      if (active) setStartRecords((current) => ({ ...current, [id]: status }));
    }
    function hasStart(w: RefereeWorkspace, attemptId: string) {
      return w.events.some(
        ({ payload }) =>
          payload.type === "attempt_started" && payload.attemptId === attemptId,
      );
    }
    function recordStart(
      id: string,
      start: NonNullable<LocalIrcView["commands"][number]["start"]>,
    ) {
      if (writingStarts.has(id) || recordedStarts.current.has(id)) return;
      writingStarts.add(id);
      const { pickId, attemptId, dependencyFingerprint } = start;
      let expectedRevision = start.expectedRevision;
      function finish(status: "saved" | "failed") {
        writingStarts.delete(id);
        recordedStarts.current.add(id);
        recordStatus(id, status);
      }
      function schedule() {
        if (!active) return;
        const timer = setTimeout(() => {
          startTimers.delete(timer);
          void save();
        }, retryDelay);
        startTimers.add(timer);
      }
      function signal() {
        return AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
      }
      async function save() {
        if (!active) return;
        const current = localWorkspace.current;
        if (current && hasStart(current, attemptId)) {
          finish("saved");
          return;
        }
        try {
          const response = await fetch(workspaceEndpoint, {
            method: "PATCH",
            signal: signal(),
            headers: {
              "Content-Type": "application/json",
              "X-OCLR-IRC-Transport": "local",
            },
            body: JSON.stringify({
              action: "start_attempt",
              pickId,
              expectedRevision,
              dependencyFingerprint,
              requestKey: id,
            }),
          });
          if (!active) return;
          if (response.ok) {
            const result = await response.json();
            if (!active) return;
            callbacks.current.onWorkspace(result.workspace);
            finish("saved");
          } else if (httpRetryable(response.status)) {
            schedule();
          } else if (response.status === 409) {
            const reload = await fetch(workspaceEndpoint, {
              cache: "no-store",
              signal: signal(),
            });
            if (!active) return;
            if (httpRetryable(reload.status)) {
              schedule();
              return;
            }
            if (!reload.ok) {
              finish("failed");
              return;
            }
            const w: RefereeWorkspace = await reload.json();
            if (!active) return;
            callbacks.current.onWorkspace(w);
            const pick = w.projection.activeSelections.at(-1);
            const attempt = pick?.attempts.at(-1);
            if (hasStart(w, attemptId)) {
              finish("saved");
            } else if (
              w.canRecord &&
              w.session &&
              w.dependencyFingerprint === dependencyFingerprint &&
              pick?.id === pickId &&
              attempt?.id === attemptId &&
              attempt.status === "pending" &&
              w.session.revision > expectedRevision
            ) {
              expectedRevision = w.session.revision;
              schedule();
            } else finish("failed");
          } else finish("failed");
        } catch (error) {
          if (retryable(error) || error instanceof SyntaxError) schedule();
          else if (active) finish("failed");
        }
      }
      recordStatus(id, "saving");
      void save();
    }
    function receive(view: LocalIrcView) {
      const w = localWorkspace.current;
      if (!active || !w) return;
      applyView({ ...view, workspace: w });
      for (const command of view.commands) {
        if (command.status === "confirmed" && command.start)
          recordStart(command.id, command.start);
      }
      setPairFailed(false);
      setError((value) => (value === "load" ? null : value));
    }
    function retryConnection() {
      reconnect = setTimeout(connect, retryDelay);
    }
    function connect() {
      try {
        local.current = new LocalIrcClient(
          endpoint + "/pair",
          fixtureId,
          subject!,
          receive,
          () => {
            if (!active) return;
            setPairFailed(true);
            callbacks.current.onRoomChange?.(null);
            setRelay((view) =>
              view?.connection
                ? {
                    ...view,
                    connection: {
                      ...view.connection,
                      connected: false,
                      status: "disconnected",
                    },
                  }
                : view,
            );
            retryConnection();
          },
        );
      } catch {
        setPairFailed(true);
        retryConnection();
      }
    }
    connect();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(reconnect);
      for (const timer of startTimers) clearTimeout(timer);
      local.current?.close();
      local.current = null;
    };
  }, [mode, paused, subject, fixtureId, endpoint, simulation]);
  useEffect(() => {
    if (simulation || mode !== "https") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const mutationAtStart = appliedMutation.current;
      try {
        const response = await fetch(endpoint, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if (!response.ok) throw Error();
        const view = (await response.json()) as RefereeIrcBrowserView;
        if (
          controller.signal.aborted ||
          mutationAtStart !== appliedMutation.current
        )
          return;
        setRelay(view);
        callbacks.current.onRoomChange?.(
          view.connection &&
            view.connection.status !== "revoked" &&
            view.connection.roomId > 0
            ? view.connection.roomId
            : null,
        );
        callbacks.current.onWorkspace(view.workspace);
        callbacks.current.onConfirmed(
          view.commands
            .filter((c) => c.status === "confirmed")
            .map((c) => c.text),
        );
        setError((value) => (value === "load" ? null : value));
      } catch {
        if (
          !controller.signal.aborted &&
          mutationAtStart === appliedMutation.current
        ) {
          setRelay(null);
          callbacks.current.onRoomChange?.(null);
          setError((value) => value ?? "load");
        }
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void poll(), document.hidden ? 10000 : 2000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [endpoint, simulation, mode]);
  const pendingCloseId =
    relay?.workspace.canRecord &&
    relay.commands.findLast((command) => command.awaitingMpClosure)?.id;
  useEffect(() => {
    if (simulation || mode !== "https" || !pendingCloseId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function checkClose() {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "check_close",
            commandId: pendingCloseId,
          }),
          signal: controller.signal,
        });
        if ([401, 403, 404].includes(response.status)) return;
      } catch {
        if (controller.signal.aborted) return;
      }
      if (!controller.signal.aborted) timer = setTimeout(checkClose, 15000);
    }
    timer = setTimeout(checkClose, 1500);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [endpoint, pendingCloseId, simulation, mode]);
  const syncQueue = useRef(syncEvents);
  syncQueue.current = syncEvents;
  const syncDone = useRef(new Set<string>()),
    syncBusy = useRef(false),
    syncPaused = useRef(false);
  const syncScopes = useRef(new Map<string, string>());
  const failedSync = useRef<string | undefined>(undefined);
  const [syncWaiting, setSyncWaiting] = useState(false);
  const syncRetryAt = useRef(0);
  const [syncError, setSyncError] = useState(false),
    [syncRetry, setSyncRetry] = useState(0);
  const [syncDetail, setSyncDetail] = useState("");
  const syncCallback = useRef(onSynced);
  syncCallback.current = onSynced;
  const connectionId = relay?.connection?.id;
  const roomId = relay?.connection?.roomId;
  const connected = !!relay?.connection?.connected;
  useEffect(() => {
    if (!syncWaiting || !connected || disabled || paused) return;
    const timer = setTimeout(
      () => setSyncWaiting(false),
      Math.max(0, syncRetryAt.current - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [syncWaiting, connected, disabled, paused]);
  useEffect(() => {
    let active = true;
    async function drain() {
      if (
        syncBusy.current ||
        syncPaused.current ||
        syncWaiting ||
        (!simulation &&
          (disabled || paused || !mode || !connected || !connectionId))
      )
        return;
      syncBusy.current = true;
      let currentEvent: string | undefined;
      try {
        for (;;) {
          if (!mounted.current) return;
          const item = syncQueue.current.find(
            (e) => !syncDone.current.has(e.id),
          );
          if (!item) break;
          currentEvent = item.id;
          if (!simulation && connectionId) {
            const attempted = syncScopes.current.get(item.id);
            if (
              (attempted && attempted !== connectionId) ||
              (item.roomId && item.roomId !== roomId)
            )
              throw new Error("IRC connection changed");
            syncScopes.current.set(item.id, connectionId);
          }
          if (simulation) {
            setHistory((current) => [
              ...current,
              {
                text: item.text,
                selection: null,
                time: new Date().toLocaleTimeString(),
              },
            ]);
          } else if (mode === "local") {
            if (!local.current || !workspace)
              throw new IrcTransportError("Disconnected");
            await local.current.request(
              {
                action: "sync_selection",
                eventId: item.id,
              },
              connectionId,
            );
          } else {
            const response = await fetch(endpoint, {
              method: "POST",
              signal: AbortSignal.timeout(10000),
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "sync_selection",
                eventId: item.id,
                expectedConnectionId: connectionId,
              }),
            });
            if (!response.ok) {
              if (httpRetryable(response.status))
                throw new IrcTransportError("Sync unavailable");
              const body = await response.json().catch(() => ({}));
              throw new Error(
                body.error ||
                  "Unable to send this command. Check its contents and try again.",
              );
            }
            const view = await response.json();
            if (active) applyView(view);
          }
          if (!mounted.current) return;
          syncDone.current.add(item.id);
          syncScopes.current.delete(item.id);
          syncCallback.current?.(item.id);
        }
        setSyncError(false);
      } catch (error) {
        if (!mounted.current) return;
        if (retryable(error)) {
          syncRetryAt.current = Date.now() + retryDelay;
          setSyncWaiting(true);
          return;
        }
        setSyncDetail(
          refereeMessage(
            tr,
            error instanceof Error && error.message === "IRC connection changed"
              ? connectionChanged
              : error instanceof Error
                ? error.message
                : "Unable to send this command. Check its contents and try again.",
          ),
        );
        failedSync.current = currentEvent;
        syncPaused.current = true;
        setSyncError(true);
        setMobileOpen(true);
      } finally {
        syncBusy.current = false;
      }
    }
    void drain();
    return () => {
      active = false;
    };
    // Requests are generated only by successful BP saves; polling never replays history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    syncEvents,
    endpoint,
    simulation,
    syncRetry,
    mode,
    connected,
    connectionId,
    roomId,
    disabled,
    paused,
    syncWaiting,
  ]);
  const launchUrl = desktopLaunchUrl(fixtureId);
  const rejoinUrl = desktopRoomJoinUrl(roomId);
  const previousCommand = relay?.commands.at(-1);
  const forceMake =
    !simulation &&
    connected &&
    relay?.connection?.roomId === 0 &&
    previousCommand?.status === "failed" &&
    previousCommand.forceMakeAvailable
      ? previousCommand
      : null;
  const statusLabels = {
    notified: tr("BP notification sent to local IRC"),
    queued: tr("Accepted by desktop IRC"),
    sending: tr("Sending to IRC"),
    sent: tr("Sent; awaiting BanchoBot confirmation"),
    confirmed: tr("Confirmed by IRC"),
    failed: tr("Command failed"),
    unknown: tr("Outcome unknown"),
    record_failed: tr("IRC confirmed; referee record needs review"),
  };
  const failureReasons: Record<string, string> = {
    "Complete the series before closing the room.": tr(
      "Complete the series before closing the room.",
    ),
    "Automatic BP sync stopped. Check the saved BP event and preceding IRC step.":
      tr(
        "Automatic BP sync stopped. Check the saved BP event and preceding IRC step.",
      ),
    "The saved BP event changed. Reload before syncing.": tr(
      "The saved BP event changed. Reload before syncing.",
    ),
    "relay:make_previous_open": tr(
      "The previous MP room is still open. Close it before creating another room.",
    ),
    "relay:make_mp_unavailable": tr(
      "The MP link did not confirm that the previous room has closed. Check the link and try again.",
    ),
    "relay:make_force_available": tr(
      "The MP link could not verify the previous room. The create command was not sent.",
    ),
    "relay:make_review": tr(
      "A previous room creation is unresolved. Check BanchoBot messages and the creation record in OCLR IRC.",
    ),
    "relay:make_bound_room": tr(
      "OCLR IRC is already attached to a match room. Leave that room and reconnect website IRC before creating another one.",
    ),
    "relay:make_storage": tr(
      "OCLR IRC could not verify the saved creation record. Check local storage and sign in again.",
    ),
    "relay:make_tab_limit": tr(
      "All eight IRC conversation tabs are in use. Close one before creating a room.",
    ),
    "relay:make_busy": tr(
      "A room request is in progress. Wait for its result before requesting a new room.",
    ),
    "relay:make_name": tr(
      "Use !mp make followed by a room name of 1–50 characters on one line.",
    ),
    "relay:make_access": tr(
      "Room creation requires an active connection to the same referee account and match. Reconnect website IRC for this match.",
    ),
    "relay:local_rejected": tr(
      "The local app rejected this command before sending. Check operation records and room state in OCLR IRC.",
    ),
    "relay:pending_operation": tr(
      "The previous room command is still waiting for a reply. OCLR IRC will check it automatically.",
    ),
    "relay:room_checks": tr(
      "The local app could not verify room settings or referee access. Check the connection and room permissions.",
    ),
    "relay:bancho_rejected": tr(
      "BanchoBot rejected this command. Check the room reply in OCLR IRC.",
    ),
    "relay:reply_timeout": tr(
      "No matching BanchoBot reply was confirmed. The result remains unknown; this command will not be resent automatically.",
    ),
    "relay:invalid_command": tr(
      "This command is not supported by the local IRC relay.",
    ),
    "relay:target_changed": tr(
      "The local room or connection changed before this command could be sent.",
    ),
  };
  async function submit(force = false) {
    const text = retry?.text ?? (force ? forceMake?.text : draft);
    if (
      inFlight.current ||
      disabled ||
      (force && (!forceMake || retry)) ||
      !text?.trim() ||
      (text.trim() === "!mp close" && !matchComplete) ||
      /[\r\n\u0000]/.test(text) ||
      (!simulation && (!connected || !subject || !connectionId || paused))
    )
      return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      if (simulation) {
        const text = draft,
          label = recordedSelectionLabel;
        if (!(await onConfirm())) {
          setError("send");
          return;
        }
        setHistory((items) => [
          ...items,
          { text, selection: label, time: new Date().toLocaleTimeString() },
        ]);
      } else {
        if (retry && retryScope.current !== connectionId) {
          setRetry(null);
          setError({ detail: connectionChanged });
          return;
        }
        retryScope.current = connectionId;
        const request = retry ?? {
          action: "queue" as const,
          requestKey: crypto.randomUUID(),
          text,
          ...(force && forceMake ? { forceFromCommandId: forceMake.id } : {}),
        };
        const make = /^!mp make(?:\s|$)/i.test(request.text);
        if (make && !retry) {
          const name = request.text.slice("!mp make ".length).trim();
          const reason = relay?.connection?.roomId
            ? "make_bound_room"
            : !request.text.startsWith("!mp make ") ||
                !name ||
                [...name].length > 50 ||
                /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(name)
              ? "make_name"
              : null;
          if (reason) {
            setError({ detail: failureReasons["relay:" + reason] });
            return;
          }
        }
        setRetry(request);
        if (mode === "local") {
          if (!local.current) throw new IrcTransportError("Disconnected");
          await local.current.request(request, connectionId);
          setRetry(null);
          onQueued();
          return;
        }
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({
            ...request,
            expectedConnectionId: connectionId,
          }),
        });
        if (!response.ok) {
          if (!httpRetryable(response.status)) {
            setRetry(null);
            const body = make ? await response.json().catch(() => null) : null;
            setError(
              make && typeof body?.error === "string"
                ? { detail: refereeMessage(tr, body.error) }
                : "send",
            );
          } else {
            retryAt.current = Date.now() + retryDelay;
            setError("uncertain");
          }
          return;
        }
        applyView(await response.json());
        setRetry(null);
        onQueued();
      }
      requestAnimationFrame(() =>
        log.current?.scrollTo({ top: log.current.scrollHeight }),
      );
    } catch (e) {
      if (e instanceof Error && e.message === "IRC connection changed") {
        setRetry(null);
        setError({ detail: connectionChanged });
      } else if (
        e instanceof Error &&
        Object.hasOwn(failureReasons, e.message)
      ) {
        setRetry(null);
        setError({ detail: failureReasons[e.message] });
      } else if (e instanceof Error && e.message === "Command rejected") {
        setRetry(null);
        setError("send");
      } else {
        retryAt.current = Date.now() + retryDelay;
        setError(simulation ? "send" : "uncertain");
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }
  const retrySubmit = useRef(submit);
  useEffect(() => {
    retrySubmit.current = submit;
  });
  useEffect(() => {
    if (!retry || !connected || sending || disabled || !subject || paused)
      return;
    const timer = setTimeout(
      () => void retrySubmit.current(),
      Math.max(0, retryAt.current - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [retry, connected, sending, disabled, subject, paused]);
  async function disconnect() {
    if (mode === "local") {
      const client = local.current;
      if (client?.supportsRecovery && connected && !inFlight.current) {
        inFlight.current = true;
        setSending(true);
        try {
          await client.request({ action: "detach" }, connectionId);
        } catch {
          // Closing still prevents new browser requests while the desktop is unreachable.
        } finally {
          inFlight.current = false;
          setSending(false);
        }
      }
      setPaused(true);
      setPairFailed(false);
      setRelay(null);
      setRetry(null);
      callbacks.current.onRoomChange?.(null);
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      if (!response.ok) throw Error();
      applyView(await response.json());
      setRetry(null);
    } catch {
      setError("send");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }
  const locked = disabled || sending || !!retry;
  const flowStatus = deriveWebsiteIrcFlowStatus({
    messages: simulation
      ? history.map((item) => ({ sender: "Referee", text: item.text }))
      : (relay?.messages ?? []),
    commands: simulation ? [] : (relay?.commands ?? []),
    syncError,
  });
  return (
    <aside
      id={id}
      tabIndex={-1}
      className={`panel ${styles.irc}`}
      data-mobile-open={mobileOpen ? "true" : "false"}
      aria-label={tr("IRC console")}
    >
      <header>
        <div className={styles.ircTitle}>
          <h2>{"IRC"}</h2>
          {!simulation && (
            <>
              <button
                type="button"
                className={styles.ircHelpTrigger}
                popoverTarget={helpId}
                aria-haspopup="dialog"
                aria-label={tr("Connection setup")}
                title={tr("Connection setup")}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M9.6 9a2.45 2.45 0 1 1 3.8 2.7c-.9.6-1.4 1.1-1.4 2.05m0 2.55h.01" />
                </svg>
              </button>
              <div
                id={helpId}
                popover="auto"
                role="dialog"
                aria-labelledby={`${helpId}-title`}
                className={styles.ircHelp}
              >
                <div className={styles.ircHelpHeading}>
                  <h3 id={`${helpId}-title`}>{tr("Connection setup")}</h3>
                  <button
                    type="button"
                    className={styles.ircHelpTrigger}
                    popoverTarget={helpId}
                    popoverTargetAction="hide"
                    aria-label={tr("Close")}
                  >
                    <span aria-hidden="true">{"×"}</span>
                  </button>
                </div>
                {!connected && (
                  <p className="small muted">
                    {tr(
                      "If the app does not open, install the latest OCLR IRC and launch it once, then try again.",
                    )}{" "}
                    <a
                      href="https://github.com/OCLR-dev/OCLR-IRC/actions/workflows/test-builds.yml"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr("Get OCLR IRC")}
                    </a>
                  </p>
                )}
                <ol>
                  <li>
                    {tr("Open oclr-irc and sign in to osu! IRC locally.")}
                  </li>
                  <li>
                    {tr(
                      "Authorize OCLR in the browser and select this assigned match.",
                    )}
                  </li>
                  <li>
                    {tr(
                      "Confirm the accounts and enable website IRC. You can then create a room from this page.",
                    )}
                  </li>
                </ol>
              </div>
            </>
          )}
          <InfoPopover
            label={tr("Command color legend")}
            triggerClassName={styles.ircLegendTrigger}
            panelClassName={styles.commandLegendPanel}
            trigger={
              <span className={styles.legendSwatchIcon} aria-hidden="true">
                <i className={styles.swatchBp} />
                <i className={styles.swatchMap} />
                <i className={styles.swatchTimer} />
                <i className={styles.swatchMatch} />
              </span>
            }
          >
            <p className={styles.commandLegendTitle}>
              {tr("Command color legend")}
            </p>
            <div className={styles.commandLegendGrid}>
              {REFEREE_COMMAND_LEGEND.map((item) => (
                <div key={item.category} className={styles.commandLegendItem}>
                  <span
                    className={styles.commandBox}
                    data-command-category={item.category}
                    data-command-role="command"
                  >
                    {item.sample}
                  </span>
                  <span>{tr(item.label)}</span>
                </div>
              ))}
            </div>
            <p className={styles.commandLegendNote}>
              {tr(
                "Bold left border marks sent commands; soft box marks BanchoBot receipts; red frame or alert badge signals manual review or intervention.",
              )}
            </p>
          </InfoPopover>
        </div>
        <div className={styles.ircHeaderRight}>
          <span
            className={`badge ${styles.ircStatusPill}`}
            data-online={connected ? "true" : "false"}
          >
            <span className={styles.ircStatusDot} aria-hidden="true" />
            {simulation
              ? tr("Simulation only")
              : connected
                ? tr("IRC connected")
                : tr("IRC not connected")}
          </span>
          <button
            type="button"
            className={`secondary ${styles.ircMobileToggle}`}
            aria-expanded={mobileOpen}
            aria-controls={bodyId}
            aria-label={
              mobileOpen ? tr("Collapse IRC console") : tr("Expand IRC console")
            }
            onClick={() => setMobileOpen((open) => !open)}
          >
            <span>{mobileOpen ? tr("Collapse") : tr("Expand")}</span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={styles.ircMobileChevron}
            >
              <path d="M4 10l4-4 4 4" />
            </svg>
          </button>
        </div>
      </header>
      <div id={bodyId} className={styles.ircBody}>
      <div className={styles.ircSessionControls}>
        {!simulation ? (
          <>
            <div
              className={styles.ircToolbarRow}
              data-stacked={!connected && launchUrl ? "true" : undefined}
            >
              {onMode && (
                <label className={styles.ircModeField}>
                  <span className={styles.ircModeLabel}>
                    {tr("IRC connection method")}
                  </span>
                  <select
                    title={tr("IRC connection method")}
                    value={mode ?? "local"}
                    disabled={
                      !mode ||
                      connected ||
                      sending ||
                      (syncEvents.length > 0 && connected)
                    }
                    onChange={(e) =>
                      onMode(e.target.value === "https" ? "https" : "local")
                    }
                  >
                    <option value="local">{tr("Local WebSocket")}</option>
                    <option value="https">{tr("OCLR server HTTPS")}</option>
                  </select>
                </label>
              )}
              <div className={styles.ircLaunchActions}>
                {!connected && launchUrl && (
                  <a className="button secondary" href={launchUrl}>
                    {tr("Open OCLR IRC")}
                  </a>
                )}
                <a className="button secondary" href="/desktop/sessions">
                  {tr("Manage connections")}
                </a>
              </div>
            </div>
            {mode === "local" && subject && paused && (
              <button type="button" onClick={() => setPaused(false)}>
                {tr("Connect locally")}
              </button>
            )}
            {mode === "local" &&
              subject &&
              !paused &&
              !relay?.connection &&
              !pairFailed && (
                <p role="status" className={styles.ircHint}>
                  {tr("Connecting to OCLR IRC…")}
                </p>
              )}
            {mode === "local" && pairFailed && (
              <p role="status" className={styles.ircHint}>
                {tr(
                  "Waiting for automatic pairing. Open an updated OCLR IRC, enable website IRC for this match with the same account and allow local network access in your browser.",
                )}
              </p>
            )}
          </>
        ) : (
          <p className="small muted">
            {tr("No real IRC connection. Simulated sends do not reach osu!.")}
          </p>
        )}
        {syncEvents.length > 0 && (
          <div role="status" className={styles.syncStatus}>
            <span>
              {syncError
                ? tr(
                    "BP saved. IRC sync is pending. Check the connection and retry safely.",
                  )
                : syncWaiting
                  ? tr(
                      "Waiting for the desktop receipt. The same request retries automatically every 3 seconds.",
                    )
                  : tr("Syncing saved BP to IRC…")}
            </span>
            {syncError && syncDetail && (
              <span className="small">{syncDetail}</span>
            )}
            {syncError && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  syncPaused.current = false;
                  setSyncError(false);
                  setSyncRetry((n) => n + 1);
                }}
              >
                {tr("Retry IRC sync")}
              </button>
            )}
            {syncError && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  const id = failedSync.current;
                  if (id) {
                    syncScopes.current.delete(id);
                    syncDone.current.add(id);
                    syncCallback.current?.(id);
                  }
                  syncPaused.current = false;
                  setSyncError(false);
                  setSyncRetry((n) => n + 1);
                }}
              >
                {tr("Dismiss IRC sync")}
              </button>
            )}
          </div>
        )}
        {!simulation && relay?.connection && (
          <div className={styles.ircConnection}>
            <span className="small">
              {relay.connection.ircUsername} ·{" "}
              {relay.connection.roomId
                ? `#mp_${relay.connection.roomId}`
                : "BanchoBot"}
            </span>
            <div className={styles.ircConnectionActions}>
              {rejoinUrl && (
                <a className="button secondary" href={rejoinUrl}>
                  {tr("Rejoin room")}
                </a>
              )}
              <button
                type="button"
                className="secondary"
                disabled={disabled || sending}
                onClick={() => void disconnect()}
              >
                {tr("Disconnect relay")}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className={styles.commandFlowWrap}>
        <div
          className={styles.commandFlowBar}
          data-intervention={flowStatus.intervention}
          role="status"
          aria-label={tr("Command progress and intervention status")}
        >
          <span
            className={styles.flowIntervention}
            data-intervention={flowStatus.intervention}
          >
            {tr(flowStatus.interventionLabel)}
          </span>
          <span
            className={styles.commandTag}
            data-command-category={flowStatus.currentCategory}
            title={tr(flowStatus.currentStep)}
          >
            {tr(flowStatus.currentStep)}
          </span>
          <span className={styles.flowNext} title={tr(flowStatus.nextStep)}>
            {tr(flowStatus.nextStep)}
          </span>
        </div>
      </div>
      <div
        className={styles.ircLog}
        role="log"
        aria-label={
          simulation ? tr("Simulated IRC history") : tr("IRC room projection")
        }
        ref={log}
        tabIndex={0}
        onScroll={(event) => {
          const pane = event.currentTarget;
          followingLog.current =
            pane.scrollHeight - pane.clientHeight - pane.scrollTop < 24;
        }}
      >
        {simulation ? (
          history.map((line, index) => {
            const highlight = classifyIrcText(line.text);
            return (
              <div className={styles.ircMessage} key={index}>
                <time>{line.time}</time>
                <div className={styles.ircCommandLine}>
                  <code
                    className={highlight ? styles.commandBox : undefined}
                    data-command-category={highlight?.category}
                    data-command-role={highlight ? "command" : undefined}
                    data-attention={highlight?.attention}
                  >
                    {line.text}
                  </code>
                  {highlight && (
                    <span className={styles.commandMeta}>
                      <span
                        className={styles.commandTag}
                        data-command-category={highlight.category}
                      >
                        {tr(highlight.label)}
                      </span>
                      {highlight.attentionLabel && (
                        <span
                          className={styles.commandAttention}
                          data-attention={highlight.attention}
                        >
                          {tr(highlight.attentionLabel)}
                        </span>
                      )}
                    </span>
                  )}
                </div>
                <small>
                  {tr("Simulation confirmed")}
                  {line.selection ? ` · ${line.selection}` : ""}
                </small>
              </div>
            );
          })
        ) : (
          <>
            {relay?.messages.map((line) => {
              const isBot = line.sender.toLowerCase() === "banchobot";
              const highlight = classifyIrcText(line.text, { isBot });
              return (
                <div className={styles.ircMessage} key={line.id}>
                  <small>
                    {line.sender} ·{" "}
                    <time dateTime={line.at}>
                      {new Date(line.at).toLocaleTimeString()}
                    </time>
                  </small>
                  <div className={styles.ircCommandLine}>
                    <code
                      className={highlight ? styles.commandBox : undefined}
                      data-command-category={highlight?.category}
                      data-command-role={
                        highlight
                          ? highlight.isBotReply
                            ? "reply"
                            : "command"
                          : undefined
                      }
                      data-attention={highlight?.attention}
                    >
                      {line.text}
                    </code>
                    {highlight && (
                      <span className={styles.commandMeta}>
                        <span
                          className={styles.commandTag}
                          data-command-category={highlight.category}
                        >
                          {tr(highlight.label)}
                        </span>
                        {highlight.attentionLabel && (
                          <span
                            className={styles.commandAttention}
                            data-attention={highlight.attention}
                          >
                            {tr(highlight.attentionLabel)}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {relay?.commands.length ? (
              <details ref={commandStatus} open className={styles.ircReceipts}>
                <summary>{tr("Command status")}</summary>
                {relay.commands.map((command) => {
                  const highlight = classifyIrcText(command.text, {
                    commandStatus: command.status,
                    hasError: Boolean(command.recordError),
                  });
                  return (
                    <div
                      className={styles.ircMessage}
                      data-command-status={command.status}
                      key={command.id}
                    >
                      <div className={styles.ircCommandLine}>
                        <code
                          className={highlight ? styles.commandBox : undefined}
                          data-command-category={highlight?.category}
                          data-command-role={highlight ? "command" : undefined}
                          data-attention={highlight?.attention}
                        >
                          {command.text}
                        </code>
                        {highlight && (
                          <span className={styles.commandMeta}>
                            <span
                              className={styles.commandTag}
                              data-command-category={highlight.category}
                            >
                              {tr(highlight.label)}
                            </span>
                            {command.automation && (
                              <span className={styles.commandSource}>
                                {tr("Auto")}
                              </span>
                            )}
                            {highlight.attentionLabel && (
                              <span
                                className={styles.commandAttention}
                                data-attention={highlight.attention}
                              >
                                {tr(highlight.attentionLabel)}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      <small
                        className={styles.commandStatusNote}
                        data-command-status={command.status}
                      >
                        {command.text === "!mp close" &&
                        command.status === "confirmed"
                          ? tr("MP link confirms room closure")
                          : command.status === "sent" &&
                              command.text.startsWith("!mp make ")
                            ? tr("Sent; awaiting room confirmation")
                            : statusLabels[command.status]}
                      </small>
                      {startRecords[command.id] === "saving" && (
                        <small>{tr("Saving confirmed match start…")}</small>
                      )}
                      {startRecords[command.id] === "saved" && (
                        <small>{tr("Match start saved on the website")}</small>
                      )}
                      {startRecords[command.id] === "failed" && (
                        <small>{statusLabels.record_failed}</small>
                      )}
                      {command.id === pendingCloseId && (
                        <small>{tr("Checking room closure via MP link")}</small>
                      )}
                      {command.recordError &&
                        failureReasons[command.recordError] && (
                          <small className={styles.commandErrorNote}>
                            {command.forceMakeAvailable
                              ? failureReasons["relay:make_force_available"]
                              : command.status === "unknown" &&
                                  command.recordError === "relay:target_changed"
                                ? failureReasons["relay:reply_timeout"]
                                : failureReasons[command.recordError]}
                          </small>
                        )}
                    </div>
                  );
                })}
              </details>
            ) : null}
          </>
        )}
        {((!simulation && !relay?.messages.length && !relay?.commands.length) ||
          (simulation && !history.length)) && (
          <p className="muted">{tr("Choose a command or pool map.")}</p>
        )}
      </div>
      <form
        ref={composerRef}
        tabIndex={-1}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className={styles.ircComposer}
      >
        {recordedSelectionLabel && (
          <p className="small" role="status">
            {tr("Recorded: {value0}", { value0: recordedSelectionLabel })}
          </p>
        )}
        <label htmlFor="referee-irc-input">{tr("IRC command")}</label>
        <input
          id="referee-irc-input"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          disabled={locked}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="submit"
          disabled={
            disabled ||
            sending ||
            !(retry?.text ?? draft).trim() ||
            ((retry?.text ?? draft).trim() === "!mp close" && !matchComplete) ||
            (!simulation && !connected) ||
            (!retry &&
              !simulation &&
              (relay?.connection?.roomId === 0
                ? !/^!mp make .+$/u.test(draft)
                : /^!mp make(?:\s|$)/i.test(draft)))
          }
        >
          {sending
            ? tr("Sending…")
            : retry
              ? tr("Retry same command")
              : simulation
                ? tr("Simulate send")
                : tr("Send to local IRC")}
        </button>
        {forceMake && !locked && (
          <details key={forceMake.id} className={styles.forceMakeDrawer}>
            <summary>{tr("Force create a new room")}</summary>
            <div className={styles.forceMakeBody}>
              <p className="small">
                {tr(
                  "The previous room may still exist. Confirm to create a new room with this command.",
                )}
              </p>
              <code className={styles.forceMakeCode}>{forceMake.text}</code>
              <div>
                <button
                  type="button"
                  className={`secondary ${styles.forceMakeBtn}`}
                  onClick={() => void submit(true)}
                >
                  {tr("Confirm new room")}
                </button>
              </div>
            </div>
          </details>
        )}
        {!simulation &&
          /^!mp make(?:\s|$)/i.test(draft) &&
          Boolean(relay?.connection?.roomId) && (
            <p className="small muted">
              {failureReasons["relay:make_bound_room"]}
            </p>
          )}
        {error && (
          <p role="alert">
            {typeof error === "object"
              ? error.detail
              : error === "load"
                ? tr(
                    "IRC projection is unavailable. Sending is paused until it reconnects.",
                  )
                : error === "uncertain"
                  ? tr(
                      "Waiting for the desktop receipt. The same request retries automatically every 3 seconds.",
                    )
                  : tr(
                      "Unable to send this command. Check its contents and try again.",
                    )}
          </p>
        )}
      </form>
      <footer className={styles.ircQuick} aria-label={tr("Quick commands")}>
        {(() => {
          const timerList = [
            ...new Set(
              timers.filter(
                (seconds): seconds is number =>
                  typeof seconds === "number" && seconds > 0,
              ),
            ),
          ];
          const roomCommands = [
            ...(startSeconds ? [`!mp start ${startSeconds}`] : []),
            "!mp aborttimer",
            ...(selectedMods ? [selectedMods] : []),
            "!mp abort",
            "!mp close",
          ];
          return (
            <>
              {timerList.length > 0 && (
                <div className={styles.ircQuickGroup}>
                  <span className={styles.ircQuickLabel}>{tr("Timers")}</span>
                  <div className={styles.ircQuickTimers}>
                    {timerList.map((seconds) => (
                      <button
                        key={seconds}
                        type="button"
                        className="secondary"
                        data-command-category="timer"
                        disabled={locked}
                        onClick={() => onPrepare(`!mp timer ${seconds}`)}
                      >
                        {seconds}s
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className={styles.ircQuickGroup}>
                <span className={styles.ircQuickLabel}>
                  {tr("Room controls")}
                </span>
                <div className={styles.ircQuickCmds}>
                  {roomCommands.map((text) => {
                    const isDanger =
                      text === "!mp abort" || text === "!mp close";
                    const quickCategory = classifyIrcText(text)?.category;
                    return (
                      <button
                        key={text}
                        type="button"
                        className="secondary"
                        data-danger={isDanger ? "true" : undefined}
                        data-command-category={quickCategory}
                        disabled={
                          locked || (text === "!mp close" && !matchComplete)
                        }
                        title={
                          text === "!mp close" && !matchComplete
                            ? tr("Complete the series before closing the room.")
                            : undefined
                        }
                        onClick={() => onPrepare(text)}
                      >
                        {text}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          );
        })()}
      </footer>
      </div>
    </aside>
  );
}
