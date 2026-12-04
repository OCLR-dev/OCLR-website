import { strToU8, zipSync } from "fflate";

export type PracticeWorkbookCell = string | number | bigint | null;
type Sheet = {
  name: string;
  rows: readonly (readonly PracticeWorkbookCell[])[];
};
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const packageRelationships =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const documentRelationships =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

function escapeXml(value: string) {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0)!;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return "";
    if (
      (code >= 0xd800 && code <= 0xdfff) ||
      code === 0xfffe ||
      code === 0xffff
    )
      return "";
    return xmlEntities[character] ?? character;
  }).join("");
}

function renderSheet({ rows }: Sheet) {
  return `<worksheet xmlns="${spreadsheet}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${rows
    .map(
      (row, index) =>
        `<row r="${index + 1}">${row
          .map((cell) => {
            if (
              typeof cell === "number" &&
              Number.isFinite(cell) &&
              Math.abs(cell) <= 999_999_999_999_999
            )
              return `<c><v>${cell}</v></c>`;
            if (typeof cell === "bigint" && cell <= 999_999_999_999_999n)
              return `<c><v>${cell}</v></c>`;
            return `<c t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(cell ?? ""))}</t></is></c>`;
          })
          .join("")}</row>`,
    )
    .join("")}</sheetData></worksheet>`;
}

export function makePracticeWorkbook(sheets: readonly Sheet[]) {
  const entries = sheets.map((sheet, index) => ({
    name: escapeXml(sheet.name),
    id: index + 1,
  }));
  const xml: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${entries.map(({ id }) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${documentRelationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${spreadsheet}" xmlns:r="${documentRelationships}"><sheets>${entries.map(({ name, id }) => `<sheet name="${name}" sheetId="${id}" r:id="rId${id}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packageRelationships}">${entries.map(({ id }) => `<Relationship Id="rId${id}" Type="${documentRelationships}/worksheet" Target="worksheets/sheet${id}.xml"/>`).join("")}</Relationships>`,
  };
  for (const [index, sheet] of sheets.entries())
    xml[`xl/worksheets/sheet${index + 1}.xml`] = renderSheet(sheet);
  return zipSync(
    Object.fromEntries(
      Object.entries(xml).map(([name, contents]) => [
        name,
        strToU8(xmlHeader + contents),
      ]),
    ),
  );
}
