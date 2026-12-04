import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";

type MockPart = {
  type: string;
  text?: string;
  sourceType?: string;
  url?: string;
};
type MockMessage = {
  id: string;
  role: "user" | "assistant";
  parts: MockPart[];
};

const mockChatState: {
  status: "ready" | "submitted" | "streaming" | "error";
  messages: MockMessage[];
  error: Error | undefined;
} = {
  status: "ready",
  messages: [],
  error: undefined,
};

const MessageContext = React.createContext<MockMessage | null>(null);

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    default: actual,
    useSyncExternalStore: () => true,
  };
});
vi.mock("next/image", () => ({
  default: (
    props: React.ImgHTMLAttributes<HTMLImageElement> & {
      unoptimized?: boolean;
    },
  ) => {
    const rest = { ...props };
    delete rest.unoptimized;
    return React.createElement("img", { ...rest, alt: rest.alt ?? "" });
  },
}));
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));
vi.mock("../../src/lib/liru-chat-history", () => ({
  restoreLiruHistory: () => [],
  saveLiruTurn: vi.fn(),
  clearLiruHistory: vi.fn(),
}));
vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    ...mockChatState,
    regenerate: vi.fn(),
    setMessages: vi.fn(),
    clearError: vi.fn(),
  }),
}));
vi.mock("@assistant-ui/ai-sdk", () => ({
  useAISDKRuntime: () => ({}),
}));
vi.mock("@assistant-ui/react", () => ({
  AssistantRuntimeProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  ThreadPrimitive: {
    Root: ({
      children,
      className,
    }: {
      children: React.ReactNode;
      className?: string;
    }) => <div className={className}>{children}</div>,
    Viewport: ({
      children,
      ...props
    }: React.HTMLAttributes<HTMLDivElement>) => (
      <div {...props}>{children}</div>
    ),
    Messages: ({
      children,
    }: {
      children: (args: { message: MockMessage }) => React.ReactNode;
    }) => (
      <>
        {mockChatState.messages.map((message) => (
          <MessageContext.Provider key={message.id} value={message}>
            {children({ message })}
          </MessageContext.Provider>
        ))}
      </>
    ),
    Suggestion: ({
      children,
      ...props
    }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
      prompt?: string;
      send?: boolean;
      clearComposer?: boolean;
    }) => {
      const rest = { ...props };
      delete rest.prompt;
      delete rest.send;
      delete rest.clearComposer;
      return <button {...rest}>{children}</button>;
    },
  },
  MessagePrimitive: {
    Root: ({
      children,
      className,
    }: {
      children: React.ReactNode;
      className?: string;
    }) => {
      const message = React.useContext(MessageContext);
      return (
        <div className={className} data-message-role={message?.role}>
          {children}
        </div>
      );
    },
    Parts: ({
      components,
    }: {
      components?: { Text?: (props: { text: string }) => React.ReactNode };
    }) => {
      const message = React.useContext(MessageContext);
      return (
        <>
          {(message?.parts ?? []).map((part, index) => {
            if (part.type === "text") {
              return (
                <React.Fragment key={index}>
                  {components?.Text ? (
                    <components.Text text={part.text ?? ""} />
                  ) : (
                    <p>{part.text}</p>
                  )}
                </React.Fragment>
              );
            }
            return null;
          })}
        </>
      );
    },
  },
  ComposerPrimitive: {
    Root: ({
      children,
      className,
    }: {
      children: React.ReactNode;
      className?: string;
    }) => <div className={className}>{children}</div>,
    Input: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
      <textarea {...props} />
    ),
    Send: ({
      children,
      ...props
    }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button {...props}>{children}</button>
    ),
    Cancel: ({
      children,
      ...props
    }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button {...props}>{children}</button>
    ),
  },
  useAuiState: (
    selector: (state: { message: { parts: MockPart[] } }) => unknown,
  ) => {
    const message = React.useContext(MessageContext);
    return selector({ message: { parts: message?.parts ?? [] } });
  },
}));

import {
  hasVisibleAssistantText,
  LiruChat,
} from "../../src/components/liru-chat";

const viewer = {
  osuId: 1001,
  username: "TestPlayer",
  avatarUrl: null,
  globalRoles: [],
};

describe("LiruChat loading state UI", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    mockChatState.status = "ready";
    mockChatState.messages = [];
    mockChatState.error = undefined;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("detects only non-empty text parts as visible assistant content", () => {
    expect(hasVisibleAssistantText([])).toBe(false);
    expect(hasVisibleAssistantText([{ type: "step-start" }])).toBe(false);
    const sourceOnly: MockPart[] = [
      { type: "source", sourceType: "url", url: "/tournaments/s11" },
    ];
    expect(hasVisibleAssistantText(sourceOnly)).toBe(false);
    expect(hasVisibleAssistantText([{ type: "text", text: "  \n\t " }])).toBe(
      false,
    );
    expect(
      hasVisibleAssistantText([
        { type: "step-start" },
        { type: "text", text: "Hello!" },
      ]),
    ).toBe(true);
  });

  it("renders only one loading row without an empty assistant bubble while streaming before first text", () => {
    mockChatState.status = "streaming";
    mockChatState.messages = [
      {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "Hakumo AI是誰" }],
      },
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "text", text: "   " }],
      },
    ];

    const html = renderToStaticMarkup(
      <LiruChat edition="s11" suggestions={[]} viewer={viewer} />,
    );

    expect(html).toContain("Hakumo AI是誰");
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading…");
    expect(html).not.toContain('data-message-role="assistant"');
    expect(html.match(/<img[^>]+chat-wink\.webp/g)).toHaveLength(1);
  });

  it("replaces the loading indicator with the assistant bubble once visible text streams in", () => {
    mockChatState.status = "streaming";
    mockChatState.messages = [
      {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "Hakumo AI是誰" }],
      },
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "text", text: "這是測試回覆。" }],
      },
    ];

    const html = renderToStaticMarkup(
      <LiruChat edition="s11" suggestions={[]} viewer={viewer} />,
    );

    expect(html).not.toContain('role="status"');
    expect(html).toContain('data-message-role="assistant"');
    expect(html).toContain("這是測試回覆。");
    expect(html.match(/<img[^>]+chat-wink\.webp/g)).toHaveLength(1);
  });

  it("omits empty assistant bubbles when a stream stops or errors before text arrives", () => {
    mockChatState.status = "error";
    mockChatState.error = new Error("500");
    mockChatState.messages = [
      {
        id: "u1",
        role: "user",
        parts: [{ type: "text", text: "Hakumo AI是誰" }],
      },
      {
        id: "a1",
        role: "assistant",
        parts: [],
      },
    ];

    const html = renderToStaticMarkup(
      <LiruChat edition="s11" suggestions={[]} viewer={viewer} />,
    );

    expect(html).toContain('role="alert"');
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('data-message-role="assistant"');
    expect(html).not.toMatch(/<img[^>]+chat-wink\.webp/);
  });
});
