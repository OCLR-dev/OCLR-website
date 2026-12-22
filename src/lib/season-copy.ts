import {
  artworkSlots,
  type ArtworkSlot,
  isUploadedArtwork,
} from "./edition-artwork-model";
import { copySchedule } from "./copy-calendar";
import { legacyStreamerRooms } from "./streamer-channels";
import { seasonCommunity } from "./season-community";
import { seasonSettings } from "./season-settings";
import type { z } from "zod";
import type { copyRequest } from "./tournament-write-contracts";
import { coachingEnabled, type Edition } from "./editions";
import type { FmPolicy } from "./mappool-model";

export type CopyRequest = z.infer<typeof copyRequest>;
export type Section = CopyRequest["sections"][number];

// Only allowlisted configuration may cross the edition boundary.
export function copyOptions(e: Edition, fm: FmPolicy) {
  // readCopyPreview builds these options again in the creation transaction.
  // Uploaded files belong to one edition. Only the omitted slot names may
  // reach the client, and only static references may enter the new draft.
  const branding = { ...e.branding };
  const omittedArtwork: ArtworkSlot[] = [];
  for (const slot of artworkSlots) {
    if (isUploadedArtwork(branding[slot])) {
      omittedArtwork.push(slot);
      branding[slot] = null;
    }
  }
  // Resolve legacy edition defaults before the slug changes. A hidden link
  // must stay hidden even if the destination has a default invitation.
  const links = seasonCommunity(e.slug, e.community);
  return {
    community: { qq: links.qq ?? null, discord: links.discord ?? null },
    streamerRooms: e.streamerRooms ?? legacyStreamerRooms(e.slug),
    schedule: copySchedule(e.schedule),
    sourceSeason: e.season,
    omittedArtwork,
    settings: seasonSettings(e),
    branding: { branding, defaultAppearance: e.defaultAppearance },
    general: { timeZone: e.timeZone, summary: e.summary },
    rules: {
      rules: e.rules,
      eligibility: e.eligibility,
      automaticEligibility: e.automaticEligibility,
      rankGraceRange: e.rankGraceRange,
    },
    questions: {
      introductionTemplateId:
        e.registration?.publicIntroductionQuestionId ??
        e.introductionTemplateId,
      questionTemplate: e.registration?.questions ?? e.questionTemplate ?? [],
    },
    roster: {
      coachesEnabled: coachingEnabled(e),
      rosterCapacity: e.rosterCapacity,
    },
    mods: { ezScoreMultiplier: e.ezScoreMultiplier, ...fm },
  };
}
export type CopyOptions = ReturnType<typeof copyOptions>;
export type CopyPreview = {
  source: string;
  revision: number;
  digest: string;
  options: CopyOptions;
  advanced: import("./season-copy-server").AdvancedCopy;
};
export function selectedOptions(options: CopyOptions, sections: Section[]) {
  const has = (section: Section) => sections.includes(section);
  const {
    playoffs,
    playoffWeeks,
    referee,
    exTiers,
    branding,
    ratings,
    ratingRefresh,
    ratingImport,
  } = options.settings;
  const templates = {
    ...(has("playoffs") && { playoffs, playoffWeeks }),
    ...(has("referee") && { referee }),
    ...(has("ex") && { exTiers }),
    ...(has("branding") && { branding, artwork: options.settings.artwork }),
    ...(has("ratings") && { ratings, ratingRefresh, ratingImport }),
  };
  return {
    fields: {
      ...(Object.keys(templates).length && { seasonSettings: templates }),
      ...(has("branding") && options.branding),
      ...(has("general") && options.general),
      ...(has("community") && { community: options.community }),
      ...(has("streamerRooms") && { streamerRooms: options.streamerRooms }),
      ...(has("schedule") && { schedule: options.schedule }),
      ...(has("rules") && options.rules),
      ...(has("questions") && options.questions),
      ...(has("roster") && options.roster),
      ...(has("mods") && { ezScoreMultiplier: options.mods.ezScoreMultiplier }),
    },
    fm: has("mods")
      ? {
          fmMode: options.mods.fmMode,
          fmRestrictions: options.mods.fmRestrictions,
        }
      : {},
  };
}
