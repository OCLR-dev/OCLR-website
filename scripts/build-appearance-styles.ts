import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import postcss from "postcss";
import ts from "typescript";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { transform } from "esbuild";
import { appearanceStyleSources } from "../src/lib/appearance-styles";
const output = new URL("../public/appearance-styles/", import.meta.url);
await mkdir(output, { recursive: true });
async function writeStylesheet(name: string, css: string) {
  const { code } = await transform(css, {
    loader: "css",
    minify: true,
    legalComments: "none",
  });
  await writeFile(new URL(`${name}.css`, output), code);
}

for (const [appearance, source] of Object.entries(appearanceStyleSources)) {
  const css = await readFile(
    new URL(`../src/app/${source}-theme.css`, import.meta.url),
    "utf8",
  );
  await writeStylesheet(appearance, css);
}

// Keep the homepage shell small while deriving its class inventory from the
// actual layout/page component tree. The original CSS remains the sole source
// for both generated outputs and component browser fixtures.
const shellClasses = new Set<string>();
const visited = new Set<string>();
function collect(file: string) {
  if (visited.has(file) || !existsSync(file)) return;
  visited.add(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      for (const token of node.text.match(/[a-zA-Z_][\w-]*/g) ?? [])
        shellClasses.add(token);
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const name = node.moduleSpecifier.text;
      const base = name.startsWith("@/")
        ? resolve("src", name.slice(2))
        : name.startsWith(".")
          ? resolve(dirname(file), name)
          : null;
      if (base)
        for (const candidate of [`${base}.tsx`, `${base}/index.tsx`])
          if (existsSync(candidate)) collect(candidate);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
collect(resolve("src/app/layout.tsx"));
collect(resolve("src/app/page.tsx"));
// Edition cards use literal class names collected above. Keep the rest of
// the tournament and registration screens in the non-homepage stylesheet.
const sharedClass =
  /^(?:site-|nav-|menu-|header-|mobile-|account-|language-|theme-|appearance-|home-|season-|countdown-|news-|footer-|spinner|pending-|loading-)/;
let shell = "",
  pages = "";
for (const name of [
  "globals",
  "public-tournament",
  "workspace",
  "header-mobile",
]) {
  const original = postcss.parse(
    await readFile(new URL(`../src/app/${name}.css`, import.meta.url), "utf8"),
  );
  const common = (selector: string) =>
    [...selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)].every(
      (match) => shellClasses.has(match[1]) || sharedClass.test(match[1]),
    );
  for (const [tree, keepCommon] of [
    [original.clone(), true],
    [original.clone(), false],
  ] as const) {
    tree.walkRules((rule) => {
      const preservesWebkitAppearance =
        !keepCommon &&
        rule.some(
          (node) => node.type === "decl" && node.prop === "-webkit-appearance",
        );
      if (preservesWebkitAppearance) return;
      const selectors = rule.selectors.filter(
        (selector) => common(selector) === keepCommon,
      );
      if (selectors.length) rule.selectors = selectors;
      else rule.remove();
    });
    tree.walkAtRules((rule) => {
      if (
        !keepCommon &&
        ["theme", "font-face", "keyframes"].includes(rule.name)
      )
        rule.remove();
      else if (rule.nodes && !rule.nodes.length) rule.remove();
    });
    if (keepCommon) shell += tree.toString();
    else pages += tree.toString();
  }
}
await writeFile(
  new URL("../src/app/shell.generated.css", import.meta.url),
  shell,
);
await writeStylesheet("pages", pages);
await writeStylesheet(
  "archive-overview",
  await readFile(
    new URL("../src/app/archive-counts.css", import.meta.url),
    "utf8",
  ),
);
