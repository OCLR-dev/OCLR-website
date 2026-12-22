import type { Edition, EditionConfiguration } from "./editions";
import { publicSeasonSettings } from "./season-settings";

// Applies to both the current edition and the revision a player accepted.
// Registration still needs its own checks before showing application questions.
export function participantConfiguration(edition: Edition): Edition;
export function participantConfiguration(
  edition: EditionConfiguration,
): EditionConfiguration;
export function participantConfiguration(
  edition: EditionConfiguration,
): EditionConfiguration {
  const {
    pickemPreset,
    awardWeekTemplate,
    draftPreset,
    questionTemplate,
    introductionTemplateId,
    streamerRooms,
    seasonSettings,
    ...fields
  } = edition;
  void pickemPreset;
  void awardWeekTemplate;
  void draftPreset;
  void questionTemplate;
  void introductionTemplateId;
  void streamerRooms;
  return {
    ...fields,
    ...(seasonSettings && {
      seasonSettings: publicSeasonSettings(seasonSettings),
    }),
  };
}
