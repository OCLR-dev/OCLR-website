"use client";
import Image from "next/image";
import Markdown, { defaultUrlTransform } from "react-markdown";
import type { Root, Parents } from "mdast";
import remarkGfm from "remark-gfm";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  type TextMessagePartProps,
  useAuiState,
} from "@assistant-ui/react";
import { useAISDKRuntime } from "@assistant-ui/ai-sdk";
import { useAppTranslations } from "@/i18n/shared";
import type { User } from "@/lib/auth/sessions";
import {
  clearLiruHistory,
  restoreLiruHistory,
  saveLiruTurn,
} from "@/lib/liru-chat-history";
import {
  rememberCompletedAnswer,
  chatTurnContext,
} from "@/lib/chat-turn-context";
import { Avatar } from "./avatar";
import { LiruChatIcon } from "./liru-chat-icon";
import styles from "./liru-chat.module.css";

export function hasVisibleAssistantText(
  parts: readonly { readonly type: string; readonly text?: unknown }[],
): boolean {
  return parts.some(
    (part) =>
      part.type === "text" &&
      typeof part.text === "string" &&
      part.text.trim().length > 0,
  );
}

function useAnswerSources() {
  const parts = useAuiState((state) => state.message.parts);
  return parts
    .filter((part) => part.type === "source" && part.sourceType === "url")
    .filter((part) => defaultUrlTransform(part.url));
}

function AnswerSources() {
  const tr = useAppTranslations();
  const sources = useAnswerSources();
  if (!sources.length) return null;
  const label = tr("Source");
  return (
    <details className={styles.sources}>
      <summary data-count={sources.length}>{label}</summary>
      <ul aria-label={label}>
        {sources.map((part) => (
          <li key={part.id}>
            <a className={styles.sourceLink} href={part.url}>
              <span>{part.title || part.url}</span>
              <span className={styles.sourceArrow} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function AnswerText({ text }: TextMessagePartProps) {
  const sources = useAnswerSources();
  if (!text.trim()) return null;
  const ids = new Set(sources.map((part) => part.id));
  const urls = new Set(sources.map((part) => part.url));
  function formatAnswerProse() {
    function walk(parent: Parents, quoted = false) {
      for (const child of parent.children) {
        if (child.type === "link" || child.type === "linkReference") continue;
        if ("children" in child)
          walk(child, quoted || child.type === "blockquote");
        if (child.type === "text") {
          child.value = child.value.replace(
            /[ \t]*\[(\d+)\]/g,
            (marker, id: string) => (ids.has(id) ? "" : marker),
          );
          if (!quoted)
            child.value = child.value.replace(
              /。[ \t\u3000]*～(?=[ \t]*$)/gmu,
              "～",
            );
        }
      }
    }
    return (tree: Root) => walk(tree);
  }
  return (
    <div className={styles.markdown}>
      <Markdown
        skipHtml
        remarkPlugins={[[remarkGfm, { singleTilde: false }], formatAnswerProse]}
        components={{
          img: () => null,
          table: ({ children }) => (
            <div className={styles.tableScroll}>
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) =>
            href && urls.has(href) ? (
              <a className="text-link" href={href}>
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

function AssistantMessage() {
  const parts = useAuiState((state) => state.message.parts);
  if (!hasVisibleAssistantText(parts)) return null;
  return (
    <MessagePrimitive.Root className={styles.reply}>
      <Image
        className={styles.avatar}
        src="/mascot/liru/chat-wink.webp"
        alt=""
        width={34}
        height={34}
        unoptimized
      />
      <div className={styles.parts}>
        <MessagePrimitive.Parts
          components={{ Source: () => null, Text: AnswerText }}
        />
        <AnswerSources />
      </div>
    </MessagePrimitive.Root>
  );
}

function UserMessage({ viewer }: { viewer: User }) {
  return (
    <MessagePrimitive.Root className={styles.question}>
      <div className={styles.questionBubble}>
        <MessagePrimitive.Parts />
      </div>
      <Avatar osuId={viewer.osuId} username={viewer.username} />
    </MessagePrimitive.Root>
  );
}

type ChatProps = {
  edition: string;
  editionName?: string;
  suggestions: readonly string[];
  viewer: User;
};

const subscribeToHydration = () => () => {};
export function LiruChat(props: ChatProps) {
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const historyKey = `oclr:liru:v1:${props.viewer.osuId}:${props.edition}`;
  return mounted ? (
    <LocalChat key={historyKey} {...props} historyKey={historyKey} />
  ) : null;
}

function LocalChat({
  edition,
  editionName,
  suggestions,
  viewer,
  historyKey,
}: ChatProps & { historyKey: string }) {
  const tr = useAppTranslations();
  const locale = tr.locale;
  const [messages] = useState(() => restoreLiruHistory(historyKey));
  const [completed] = useState(() => {
    const answers = new Map<string, string>();
    for (let i = 1; i < messages.length; i += 2)
      rememberCompletedAnswer(answers, messages[i - 1], messages[i]);
    return answers;
  });
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ messages }) => ({
          body: {
            edition,
            locale,
            ...chatTurnContext(messages, completed),
          },
        }),
        fetch: async (input, init) => {
          const response = await fetch(input, init);
          if (!response.ok) throw new Error(String(response.status));
          return response;
        },
      }),
    [edition, locale, completed],
  );
  const chat = useChat({
    id: historyKey,
    messages,
    transport,
    onFinish: ({ messages, isAbort, isDisconnect, isError, finishReason }) => {
      if (
        !isAbort &&
        !isDisconnect &&
        !isError &&
        finishReason !== "interrupted" &&
        finishReason !== "error"
      ) {
        rememberCompletedAnswer(completed, messages.at(-2), messages.at(-1));
        saveLiruTurn(historyKey, messages);
      }
    },
  });
  const runtime = useAISDKRuntime(chat);
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const last = chat.messages.at(-1);
  const waiting =
    busy &&
    (chat.status === "submitted" ||
      last?.role !== "assistant" ||
      !hasVisibleAssistantText(last.parts));
  const hasMessages = chat.messages.length > 0;
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root className={styles.chat}>
        <div className={styles.canvas}>
          {!hasMessages && !waiting && (
            <div className={styles.welcome}>
              <div className={styles.welcomeAvatar} aria-hidden="true">
                <LiruChatIcon size={38} />
              </div>
              <strong className={styles.welcomeTitle}>
                {editionName
                  ? `${tr("Ask Liru")} · ${editionName}`
                  : tr("Ask Liru")}
              </strong>
              <p className={styles.welcomeBody}>
                {tr(
                  "Liru can help with public information for this OCLR season. Try asking about the schedule, rules, mappools or results.",
                )}
              </p>
            </div>
          )}
          <ThreadPrimitive.Viewport
            className={styles.history}
            role="log"
            aria-label={tr("Conversation")}
          >
            <ThreadPrimitive.Messages>
              {({ message }) => {
                if (message.role === "user")
                  return <UserMessage viewer={viewer} />;
                if (message.role === "assistant") return <AssistantMessage />;
                return null;
              }}
            </ThreadPrimitive.Messages>
            {waiting && (
              <div role="status" className={styles.pending}>
                <Image
                  className={styles.avatar}
                  src="/mascot/liru/chat-wink.webp"
                  alt=""
                  width={34}
                  height={34}
                  unoptimized
                />
                <span className={styles.pendingBubble}>
                  <span className={styles.pendingDots} aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span>{tr("Loading…")}</span>
                </span>
              </div>
            )}
          </ThreadPrimitive.Viewport>
        </div>
        {chat.error && (
          <div role="alert" className={styles.errorBanner}>
            {chat.error.message === "401" ? (
              <a href={`/auth/osu?chat_edition=${encodeURIComponent(edition)}`}>
                {tr("Sign in to ask Liru")}
              </a>
            ) : chat.error.message === "429" ? (
              tr("Please wait a minute before asking again.")
            ) : (
              tr("Liru could not finish the answer. Please try again.")
            )}
          </div>
        )}
        <ComposerPrimitive.Root className={styles.composer}>
          <div className={styles.suggestions}>
            {suggestions.map((question) => (
              <ThreadPrimitive.Suggestion
                key={question}
                type="button"
                className={`secondary ${styles.suggestionChip}`}
                prompt={question}
                send
                clearComposer={false}
                disabled={busy || chat.error?.message === "401"}
              >
                <svg
                  className={styles.suggestionIcon}
                  viewBox="0 0 16 16"
                  width="11"
                  height="11"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M8 1.2 9.7 6.3 14.8 8 9.7 9.7 8 14.8 6.3 9.7 1.2 8 6.3 6.3 8 1.2Z" />
                </svg>
                {question}
              </ThreadPrimitive.Suggestion>
            ))}
          </div>
          <div className={styles.inputBox}>
            <ComposerPrimitive.Input
              aria-label={tr("Ask Liru")}
              placeholder={tr("Ask about this season…")}
              maxLength={1500}
              rows={2}
            />
            <div className={styles.actions}>
              <div className={styles.actionsLeft}>
                {!busy && hasMessages && chat.error?.message !== "401" && (
                  <button
                    type="button"
                    className={`secondary ${styles.retry}`}
                    onClick={() => void chat.regenerate()}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                      <path d="M21 3v6h-6" />
                    </svg>
                    {tr("Try again")}
                  </button>
                )}
                {!busy && hasMessages && (
                  <button
                    type="button"
                    className={`secondary ${styles.retry} ${styles.clearBtn}`}
                    onClick={() => {
                      clearLiruHistory(historyKey);
                      completed.clear();
                      chat.setMessages([]);
                      chat.clearError();
                    }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                    </svg>
                    {tr("Clear")}
                  </button>
                )}
                {(!hasMessages || busy) && (
                  <span className={styles.composerHint}>
                    {tr("Enter to send · Shift + Enter for newline")}
                  </span>
                )}
              </div>
              {busy ? (
                <ComposerPrimitive.Cancel className={styles.stopBtn}>
                  <svg
                    viewBox="0 0 16 16"
                    width="11"
                    height="11"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="10" height="10" rx="2" />
                  </svg>
                  {tr("Stop")}
                </ComposerPrimitive.Cancel>
              ) : (
                <ComposerPrimitive.Send className={styles.sendBtn}>
                  {tr("Send")}
                  <svg
                    viewBox="0 0 24 24"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M22 2 11 13" />
                    <path d="M22 2 15 22l-4-9-9-4Z" />
                  </svg>
                </ComposerPrimitive.Send>
              )}
            </div>
          </div>
        </ComposerPrimitive.Root>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}
