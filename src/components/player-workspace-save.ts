"use client";
import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type {
  availabilityWrite,
  captainStrategyWrite,
  practiceWrite,
  WorkspaceWriteInput,
} from "@/lib/player-workspace-contracts";

/** Retain the request key after an uncertain response so retrying cannot duplicate a write. */
export function useWorkspaceSave<
  Operation extends
    | typeof practiceWrite
    | typeof availabilityWrite
    | typeof captainStrategyWrite,
>(operation: Operation, edition: string) {
  const tr = useAppTranslations();
  const receipt = useRef<{ payload: string; key: string } | null>(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState<{
    unconfirmed?: WorkspaceWriteInput<Operation>;
  }>();
  async function save(
    input: WorkspaceWriteInput<Operation>,
    successMessage = tr("Saved"),
  ) {
    if (running.current) return;
    const payload = JSON.stringify(input);
    if (receipt.current?.payload !== payload)
      receipt.current = { payload, key: crypto.randomUUID() };
    running.current = true;
    setBusy(true);
    setMessage("");
    setFailure(undefined);
    let unconfirmed: WorkspaceWriteInput<Operation> | undefined = input;
    let failureMessage = tr(
      "Could not confirm the save. Retry to safely confirm your change.",
    );
    try {
      const response = await fetch(
        operation.path.replace("{edition}", edition),
        {
          method: operation.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...input, requestKey: receipt.current.key }),
        },
      );
      const result: unknown = await response.json();
      if (!response.ok) {
        const error = operation.error.safeParse(result);
        if (error.success) {
          failureMessage = tr(error.data.error);
          if (response.status >= 400 && response.status < 500)
            unconfirmed = undefined;
        }
        throw new Error();
      }
      const parsed = operation.response.parse(result);
      receipt.current = null;
      setMessage(successMessage);
      return parsed.version;
    } catch {
      setFailure({ unconfirmed });
      setMessage(failureMessage);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return {
    save,
    busy,
    message,
    failed: Boolean(failure),
    unconfirmed: failure?.unconfirmed,
  };
}

export function useUnsavedWorkspace(dirty: boolean) {
  const tr = useAppTranslations();
  const [continuation, setContinuation] = useState<(() => void) | null>(null);
  const approvedLink = useRef<HTMLAnchorElement | null>(null);

  function confirmDiscard(action: () => void) {
    if (dirty) setContinuation(() => action);
    else action();
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const navigate = (event: MouseEvent) => {
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link === approvedLink.current ||
        link.target === "_blank" ||
        link.hasAttribute("download") ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const url = new URL(link.href);
      // Cross-origin navigation unloads the page and uses the browser guard.
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search)
        return;
      event.preventDefault();
      event.stopPropagation();
      // Replay the original link so Next.js keeps its navigation behaviour.
      setContinuation(() => () => {
        if (!link.isConnected || link.href !== url.href) return;
        approvedLink.current = link;
        try {
          link.click();
        } finally {
          approvedLink.current = null;
        }
      });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty]);

  return {
    confirmDiscard,
    discardDialog: {
      open: continuation !== null,
      title: tr("Unsaved changes"),
      description: tr("Discard your unsaved changes?"),
      confirmLabel: tr("Discard changes"),
      destructive: true,
      onCancel: () => setContinuation(null),
      onConfirm: () => {
        setContinuation(null);
        continuation?.();
      },
    },
  };
}
