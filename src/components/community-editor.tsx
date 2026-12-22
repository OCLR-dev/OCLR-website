"use client";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { Edition } from "@/lib/editions";
import { communitySchema, type Community } from "@/lib/community-model";
import controls from "./compact-controls.module.css";

type Mode = "inherit" | "hide" | "custom";
function mode(link: unknown): Mode {
  return link === undefined ? "inherit" : link === null ? "hide" : "custom";
}
function initial(links?: Community) {
  return {
    qq: mode(links?.qq),
    id: links?.qq?.id ?? "",
    href: links?.qq?.href ?? "",
    discord: mode(links?.discord),
    invite: links?.discord ?? "",
  };
}
export function useCommunity(edition: Edition) {
  const baseline = JSON.stringify([edition.slug, edition.community]);
  const [previous, setPrevious] = useState(baseline);
  const [value, set] = useState(() => initial(edition.community));
  if (previous !== baseline) {
    setPrevious(baseline);
    set(initial(edition.community));
  }
  const parsed = communitySchema.safeParse({
    ...(value.qq !== "inherit" && {
      qq: value.qq === "hide" ? null : { id: value.id, href: value.href },
    }),
    ...(value.discord !== "inherit" && {
      discord: value.discord === "hide" ? null : value.invite,
    }),
  });
  const dirty =
    JSON.stringify(value) !== JSON.stringify(initial(edition.community));
  return {
    value,
    set,
    valid: parsed.success,
    fields: dirty && parsed.success ? { community: parsed.data } : {},
  };
}

export function CommunityEditor({
  value,
  set,
  valid,
}: ReturnType<typeof useCommunity>) {
  const tr = useAppTranslations();
  function select(key: "qq" | "discord") {
    return (
      <label className="field">
        <span>{key === "qq" ? tr("QQ group") : "Discord"}</span>
        <select
          value={value[key]}
          onChange={(e) => set({ ...value, [key]: e.target.value })}
        >
          <option value="inherit">{tr("Use the default link")}</option>
          <option value="hide">{tr("Hide")}</option>
          <option value="custom">{tr("Use a season invitation")}</option>
        </select>
      </label>
    );
  }
  return (
    <fieldset className={`settings-card form-stack ${controls.fields}`}>
      <legend>{tr("Community invitations")}</legend>
      <p className="small muted">
        {tr(
          "These links appear on the homepage and in the Wiki when this tournament is featured.",
        )}
      </p>
      {select("qq")}
      {value.qq === "custom" && (
        <>
          <label className="field">
            <span>{tr("QQ group number")}</span>
            <input
              inputMode="numeric"
              required
              maxLength={12}
              value={value.id}
              onChange={(e) => set({ ...value, id: e.target.value })}
            />
          </label>
          <label className="field">
            <span>{tr("QQ invitation link")}</span>
            <input
              type="url"
              required
              maxLength={512}
              placeholder="https://qm.qq.com/q/…"
              value={value.href}
              onChange={(e) => set({ ...value, href: e.target.value })}
            />
          </label>
        </>
      )}
      {select("discord")}
      {value.discord === "custom" && (
        <label className="field">
          <span>{tr("Discord invitation link")}</span>
          <input
            type="url"
            required
            maxLength={512}
            placeholder="https://discord.gg/…"
            value={value.invite}
            onChange={(e) => set({ ...value, invite: e.target.value })}
          />
        </label>
      )}
      {!valid && (
        <p className="error-text" role="alert">
          {tr(
            "Check the group number and use HTTPS invitations from qm.qq.com, discord.gg or discord.com/invite.",
          )}
        </p>
      )}
    </fieldset>
  );
}
