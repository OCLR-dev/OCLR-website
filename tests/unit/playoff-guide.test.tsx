import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import en from "../../messages/en";
import {
  PlayoffGuide,
  PlayoffStandings,
} from "../../src/components/playoff-guide";

it("shows the public playoff stages and tied places without organizer controls or a second final", () => {
  const render = (child: React.ReactNode) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {child}
      </NextIntlClientProvider>,
    );
  const guide = render(<PlayoffGuide slug="s11" />);
  expect(guide.match(/<strong>.*?<\/strong>/g)).toEqual([
    "<strong>Semi-Finals</strong>",
    "<strong>Finals</strong>",
    "<strong>Grand Finals</strong>",
  ]);
  expect(guide).toContain("L10 · GF");
  expect(guide).not.toMatch(/reset|GF2|<details/i);
  expect(render(<PlayoffStandings places={[]} />)).toBe("");
  const places = [
    { teamId: "a", name: "Team A", start: 1, end: 1 },
    { teamId: "b", name: "Team B", start: 9, end: 12 },
  ];
  expect(render(<PlayoffStandings places={places} />)).toContain(
    "<strong>9–12</strong><span>Team B</span>",
  );
});
