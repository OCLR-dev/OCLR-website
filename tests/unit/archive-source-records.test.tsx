import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import {
  ArchiveRosterSources,
  ArchiveSourceRecords,
} from "@/components/archive-source-records";
import { english } from "@/i18n/translate";
import { historicalSourceDetails } from "../fixtures/historical-source-details";

vi.mock("@/i18n/server", () => ({ getAppTranslations: async () => english }));

it("keeps roster names and replacements public, with evidence in the admin appendix", async () => {
  const archive = historicalSourceDetails();
  const roster = async (teamId?: string) =>
    renderToStaticMarkup(await ArchiveRosterSources({ archive, teamId }));
  const all = await roster();
  expect(all).toContain("Synthetic unknown captain");
  expect(all).toContain("Synthetic former name");
  expect(all).toContain("Synthetic later name");
  expect(all).not.toContain("Synthetic!");
  expect(all).not.toContain("<a ");

  const team = await roster("alpha");
  expect(team).toContain("Synthetic former name");
  expect(team).not.toContain("Synthetic unknown captain");
  expect(team).not.toContain("Synthetic!");

  const appendix = renderToStaticMarkup(
    await ArchiveSourceRecords({ archive }),
  );
  expect(appendix).toContain(archive.sourceFacts![0].source);
  expect(appendix).toContain(archive.qualifiers![0].source);
});
