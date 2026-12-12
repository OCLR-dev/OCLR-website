import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function readSource(relativePath: string) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

describe("shared mappool row column-width rules (#2161)", () => {
  const sharedLayoutCss = readSource("src/components/mappool-row-layout.css");
  const editorCss = readSource("src/components/mappool-editor.css");
  const workbenchCss = readSource(
    "src/components/mappool-workbench.module.css",
  );
  const trayCss = readSource("src/components/mappool-comment-tray.module.css");
  const editorTsx = readSource("src/components/mappool-editor.tsx");
  const orderTsx = readSource("src/components/mappool-order.tsx");
  const workbenchTsx = readSource("src/components/mappool-workbench.tsx");

  it("defines one shared desktop split and <=900px vertical stack in mappool-row-layout.css", () => {
    expect(sharedLayoutCss).toContain(
      "--mappool-row-split-columns: minmax(0, 1fr) minmax(0, min(42%, 30rem));",
    );
    expect(sharedLayoutCss).toContain(
      "--mappool-row-stacked-columns: minmax(0, 1fr);",
    );
    expect(sharedLayoutCss).toMatch(
      /@media\s*\(max-width:\s*900px\)\s*\{[\s\S]*--mappool-row-split-columns:\s*var\(--mappool-row-stacked-columns\);/,
    );
  });

  it("imports the shared layout stylesheet in both admin mappools and selection workbench entries", () => {
    expect(editorTsx).toContain('import "./mappool-row-layout.css";');
    expect(orderTsx).toContain('import "./mappool-row-layout.css";');
    expect(workbenchTsx).toContain('import "./mappool-row-layout.css";');
  });

  it("applies the same column rule across both stylesheets without legacy fixed 264px/224px tray tracks", () => {
    expect(editorCss).toContain(
      "grid-template-columns: var(--mappool-row-split-columns);",
    );
    expect(workbenchCss).toContain(
      "grid-template-columns: var(--mappool-row-split-columns);",
    );

    expect(editorCss).not.toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*(?:264|224)px/);
    expect(workbenchCss).not.toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*(?:264|224)px/);
  });

  it("protects narrowed beatmap sheets and long comments from crowding or horizontal overflow in both entries", () => {
    for (const css of [editorCss, workbenchCss]) {
      expect(css).toContain("container: mappool-row-main / inline-size;");
      expect(css).toContain("@container mappool-row-main (max-width: 460px)");
    }
    expect(trayCss).toContain("-webkit-line-clamp: 2;");
    expect(trayCss).toContain("overflow-wrap: anywhere;");
  });
});
