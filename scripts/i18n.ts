/** Extract explicit UI calls and service errors; never harvest organizer content. */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { locales, type Locale } from "../src/i18n/config";
import {
  messageModule,
  messageModules,
  type MessageModule,
} from "./i18n-modules";

const catalogPath = (locale: Locale, feature: MessageModule) =>
  `messages/${locale}/${feature}.json`;

export function readCatalog(locale: Locale) {
  const directory = `messages/${locale}`;
  const expectedFiles = new Set(
    messageModules.map((feature) => `${feature}.json`),
  );
  for (const file of readdirSync(directory)) {
    if (file.endsWith(".json") && !expectedFiles.has(file))
      throw new Error(`${directory}/${file}: unknown translation module.`);
  }

  const locations = new Map<string, MessageModule>();
  const entries: [string, string][] = [];
  for (const feature of messageModules) {
    const path = catalogPath(locale, feature);
    const messages = JSON.parse(readFileSync(path, "utf8")) as Record<
      string,
      string
    >;
    for (const [key, message] of Object.entries(messages)) {
      const previous = locations.get(key);
      if (previous)
        throw new Error(`${path}: ${key} is also in ${previous}.json.`);
      locations.set(key, feature);
      entries.push([key, message]);
    }
  }
  return { ui: Object.fromEntries(entries), locations };
}

export function sourceMessages() {
  return new Set(sourceMessageModules().keys());
}

function sourceMessageModules() {
  const messages = new Map<string, Set<MessageModule>>();
  for (const name of readdirSync(resolve("src"), {
    recursive: true,
  }) as string[]) {
    if (!/\.tsx?$/.test(name)) continue;
    const feature = messageModule(name);
    const file = ts.createSourceFile(
      name,
      readFileSync(resolve("src", name), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      name.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const walk = (node: ts.Node) => {
      let value: ts.Node | undefined;
      if (ts.isCallExpression(node) && node.expression.getText(file) === "tr")
        value = node.arguments[0];
      if (
        ts.isNewExpression(node) &&
        ["HttpError", "ApplicationFieldError"].includes(
          node.expression.getText(file),
        )
      )
        value = node.arguments?.[1];
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(file) === "DeveloperApiError"
      )
        value = node.arguments?.[2];
      if (value && ts.isStringLiteral(value)) {
        const modules = messages.get(value.text) ?? new Set<MessageModule>();
        modules.add(feature);
        messages.set(value.text, modules);
      }
      ts.forEachChild(node, walk);
    };
    walk(file);
  }
  return messages;
}
export function extract() {
  const catalogs = {
    en: readCatalog("en"),
    "zh-Hans": readCatalog("zh-Hans"),
    "zh-Hant": readCatalog("zh-Hant"),
  };
  const source = catalogs.en;
  for (const [message, modules] of sourceMessageModules()) {
    if (source.locations.has(message)) continue;
    const key = `m${createHash("sha256").update(message).digest("hex").slice(0, 12)}`;
    if (source.locations.has(key)) {
      if (source.ui[key] !== message)
        throw new Error("Translation key collision.");
      continue;
    }
    const [feature] = modules;
    source.locations.set(key, modules.size === 1 ? feature : "shared");
    source.ui[key] = message;
  }

  for (const locale of locales) {
    const { ui, locations } = catalogs[locale];
    for (const [key, feature] of source.locations) {
      const current = locations.get(key);
      if (current && current !== feature)
        throw new Error(
          `${catalogPath(locale, current)}: move ${key} to ${feature}.json.`,
        );
      if (!current) {
        locations.set(key, feature);
        ui[key] = "";
      }
    }
  }

  for (const locale of locales) {
    const { ui, locations } = catalogs[locale];
    const keys = [...locations.keys()].sort();
    for (const feature of messageModules) {
      const path = catalogPath(locale, feature);
      const part = Object.fromEntries(
        keys
          .filter((key) => locations.get(key) === feature)
          .map((key) => [key, ui[key]]),
      );
      const contents = `${JSON.stringify(part, null, 2)}\n`;
      if (contents !== readFileSync(path, "utf8"))
        writeFileSync(path, contents);
    }
  }
  console.log(
    "Catalogs synchronized. Fill new empty translations, then run npm run test:i18n.",
  );
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  extract();
