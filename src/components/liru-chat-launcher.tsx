"use client";

import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import { chatEditionForPage, type ChatEdition } from "@/lib/chat-edition";
import type { User } from "@/lib/auth/sessions";
import { pickLiruSuggestions } from "@/lib/liru-chat-suggestions";
import { LiruChatIcon } from "./liru-chat-icon";
import styles from "./liru-chat.module.css";

const Chat = lazy(() =>
  import("./liru-chat").then(({ LiruChat }) => ({ default: LiruChat })),
);

export function SiteLiruChat({
  path,
  query,
  editions,
  viewer,
}: {
  path: string;
  query: Pick<URLSearchParams, "get" | "toString"> | null;
  editions: readonly ChatEdition[];
  viewer: User | null;
}) {
  const edition = chatEditionForPage(path, query, editions);
  if (!edition) return null;
  const search = query?.toString();
  return (
    <LiruChatLauncher
      key={edition.slug}
      edition={edition}
      returnTo={path + (search ? "?" + search : "")}
      viewer={viewer}
    />
  );
}

function LiruChatLauncher({
  edition,
  returnTo,
  viewer,
}: {
  edition: ChatEdition;
  returnTo: string;
  viewer: User | null;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showDisclosure, setShowDisclosure] = useState(true);
  const panel = useRef<HTMLElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    left: number;
    top: number;
  } | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    const openChat = () => {
      if (window.location.hash !== "#ask-liru" || !panel.current) return;
      if (!panel.current.matches(":popover-open")) panel.current.showPopover();
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
    };
    openChat();
    window.addEventListener("hashchange", openChat);
    return () => window.removeEventListener("hashchange", openChat);
  }, [returnTo]);
  const label = tr("Ask Liru");
  const disclosureId = `${id}-disclosure`;
  return (
    <>
      <button
        type="button"
        className={styles.launcher}
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={label}
        title={label}
        data-dragging={dragging ? "true" : undefined}
        style={
          position &&
          ({
            "--launcher-x": `${position.left}px`,
            "--launcher-y": `${position.top}px`,
          } as CSSProperties)
        }
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          moved.current = false;
          if (event.pointerType !== "mouse") return;

          const { left, top } = event.currentTarget.getBoundingClientRect();
          drag.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            left,
            top,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = drag.current;
          if (!active || active.pointerId !== event.pointerId) return;
          const dx = event.clientX - active.startX;
          const dy = event.clientY - active.startY;
          if (!moved.current && Math.hypot(dx, dy) < 5) return;

          if (!moved.current) {
            moved.current = true;
            setDragging(true);
          }
          setPosition({ left: active.left + dx, top: active.top + dy });
        }}
        onLostPointerCapture={(event) => {
          if (drag.current?.pointerId === event.pointerId) {
            drag.current = null;
            setDragging(false);
          }
        }}
        onClick={(event) => {
          if (event.detail > 0 && moved.current) event.preventDefault();
        }}
      >
        <span className={styles.launcherAvatar}>
          <span className={styles.mascotInner}>
            <LiruChatIcon size={28} />
          </span>
          <span className={styles.launcherChatBadge} aria-hidden="true">
            <svg
              viewBox="0 0 16 16"
              width="9"
              height="9"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M2.5 3.5A1.5 1.5 0 0 1 4 2h8a1.5 1.5 0 0 1 1.5 1.5v5.5A1.5 1.5 0 0 1 12 10.5H6.4L3.6 13a.5.5 0 0 1-.83-.37V10.5H4A1.5 1.5 0 0 1 2.5 9V3.5Z" />
            </svg>
          </span>
        </span>
        <span className={styles.launcherLabel} aria-hidden="true">
          {label}
        </span>
      </button>
      <section
        ref={panel}
        id={id}
        onToggle={(event) => {
          if (
            viewer &&
            event.target === event.currentTarget &&
            event.newState === "open"
          )
            setSuggestions(pickLiruSuggestions(tr));
        }}
        popover="auto"
        role="dialog"
        aria-labelledby={id + "-title"}
        className={styles.popup}
      >
        <header className={styles.popupHeader}>
          <h2 id={id + "-title"} className={styles.popupTitle}>
            <span className={styles.mascotRing}>
              <span className={styles.mascotInner}>
                <LiruChatIcon size={28} />
              </span>
            </span>
            <span className={styles.titleRow}>
              <span>{label}</span>
              <span className="sr-only">{" · "}</span>
              <span className={styles.seasonPill}>{edition.name}</span>
            </span>
          </h2>
          <div className={styles.popupHeaderActions}>
            {viewer && (
              <button
                type="button"
                className={`secondary ${styles.headerIconBtn}`}
                data-active={showDisclosure ? "true" : undefined}
                aria-expanded={showDisclosure}
                aria-controls={disclosureId}
                aria-label={tr("Conversation and data notice")}
                title={tr("Conversation and data notice")}
                onClick={() => setShowDisclosure((open) => !open)}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className={`secondary ${styles.close}`}
              popoverTarget={id}
              popoverTargetAction="hide"
              aria-label={tr("Close")}
              title={tr("Close")}
            >
              ×
            </button>
          </div>
        </header>
        {viewer ? (
          <>
            {showDisclosure && (
              <p id={disclosureId} className={styles.disclosure}>
                <svg
                  viewBox="0 0 24 24"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
                <span>
                  {tr(
                    "This device keeps your last 20 completed turns. Your question, up to 3 recent question-and-answer pairs and relevant public tournament information are sent to the configured AI provider.",
                  )}
                </span>
              </p>
            )}
            {suggestions.length > 0 && (
              <Suspense fallback={null}>
                <Chat
                  edition={edition.slug}
                  editionName={edition.name}
                  suggestions={suggestions}
                  viewer={viewer}
                />
              </Suspense>
            )}
          </>
        ) : (
          <div className={styles.guestWrap}>
            <div className={styles.guestCard}>
              <div className={styles.welcomeAvatar} aria-hidden="true">
                <LiruChatIcon size={40} />
              </div>
              <p className={styles.guestBody}>
                {tr(
                  "Liru can help with public information for this OCLR season. Try asking about the schedule, rules, mappools or results.",
                )}
              </p>
              <a
                className={`button ${styles.guestCta}`}
                href={
                  "/auth/osu?" +
                  new URLSearchParams({
                    chat_edition: edition.slug,
                    chat_return: returnTo,
                  })
                }
              >
                {tr("Sign in to ask Liru")}
              </a>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
