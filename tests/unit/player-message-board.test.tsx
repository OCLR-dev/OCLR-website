import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { PlayerMessageBoard } from "../../src/components/player-message-board";
import messages from "../../messages/en";
function render(viewerId?: number) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <PlayerMessageBoard
        edition="test-cup"
        playerId={190004}
        name="Synthetic Player"
        signedIn={viewerId !== undefined}
        viewerId={viewerId}
      />
    </NextIntlClientProvider>,
  );
}
describe("player message board", () => {
  it("does not offer Edit or Delete without a message written by the viewer", () => {
    // Signed out: an empty board must not compare undefined with undefined.
    for (const viewerId of [undefined, 190001]) {
      const html = render(viewerId);
      expect(html).not.toContain('aria-label="Edit message"');
      expect(html).not.toContain('aria-label="Delete message"');
    }
  });

  it("renders a pinned bottom composer, thread count, and avatar-left threaded cards in drawer mode", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <PlayerMessageBoard
          edition="test-cup"
          playerId={190004}
          name="Synthetic Player"
          signedIn
          viewerId={190001}
          showAll
          pinnedComposer
          headerSlot={<div data-testid="bio-slot">Long bio</div>}
          initialMessages={[
            {
              id: "m-1",
              authorId: 190001,
              author: "Emik",
              text: "Great allrounder!",
              createdAt: "2026-10-29T13:59:00.000Z",
              version: "1",
            },
          ]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('data-testid="bio-slot"');
    expect(html).toContain("event-drawer-board");
    expect(html).toContain("event-drawer-scroll");
    expect(html).toContain("event-thread-count");
    expect(html).toContain("is-threaded");
    expect(html).toContain('data-own="true"');
    expect(html).toContain("event-message-you");
    expect(html).toContain('aria-label="Edit message"');
    expect(html).toContain('aria-label="Delete message"');
    expect(html).toContain("event-drawer-composer");
    expect(html).toContain("event-composer-shell");
    expect(html).toContain("Post message");
    expect(html).not.toContain(">Leave a message<");
  });

  it("renders a signed-out prompt in the pinned footer when viewer is not signed in", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <PlayerMessageBoard
          edition="test-cup"
          playerId={190004}
          name="Synthetic Player"
          signedIn={false}
          showAll
          pinnedComposer
          initialMessages={[]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("event-empty-board");
    expect(html).toContain("No comments yet.");
    expect(html).toContain("event-signed-out-bar");
    expect(html).toContain("Sign in with osu! to leave a signed message");
  });
});
