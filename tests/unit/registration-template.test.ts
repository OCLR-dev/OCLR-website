import { expect, it } from "vitest";
import { edition } from "../fixtures/edition";
import { editionSchema } from "../../src/lib/editions";
import { portableEdition } from "../../src/lib/historical-season-json";
import { participantConfiguration } from "../../src/lib/participant-configuration";
import { copyOptions, selectedOptions } from "../../src/lib/season-copy";
import { applyRegistrationSettings } from "../../src/lib/registration-template";

const question = {
  id: "intro",
  label: "Public introduction",
  type: "text",
  required: false,
  maxLength: 200,
} as const;
const draft = editionSchema.parse({
  ...edition,
  registration: null,
  questionTemplate: [question],
  introductionTemplateId: question.id,
});
const windowSettings = {
  ...edition.registration!,
  enabled: true,
  questions: [question],
  publicIntroductionQuestionId: question.id,
};

it("copies only the question definitions and suggestion from a configured window or a pending draft", () => {
  for (const source of [{ ...edition, registration: windowSettings }, draft]) {
    const options = copyOptions(source, {
      fmMode: "free_mod",
      fmRestrictions: "",
    });
    const selected = selectedOptions(options, ["questions"]);
    expect(selected.fields).toEqual({
      questionTemplate: [question],
      introductionTemplateId: question.id,
    });
    expect(selectedOptions(options, ["rules"]).fields).not.toHaveProperty(
      "introductionTemplateId",
    );
  }
});

it("saves pending public use privately until the organizer confirms the new question", () => {
  const saved = applyRegistrationSettings(draft, {
    ...windowSettings,
    enabled: false,
  });
  expect(saved.registration?.publicIntroductionQuestionId).toBeNull();
  expect(saved.introductionTemplateId).toBe(question.id);
  expect(saved).not.toHaveProperty("questionTemplate");
  expect(editionSchema.safeParse(saved).success).toBe(true);
  for (const e of [draft, saved]) {
    expect(participantConfiguration(e)).not.toHaveProperty(
      "introductionTemplateId",
    );
    expect(portableEdition(e)).not.toHaveProperty("introductionTemplateId");
    expect(() => applyRegistrationSettings(e, windowSettings)).toThrow(
      /Confirm/,
    );
    expect(() =>
      applyRegistrationSettings(e, {
        ...windowSettings,
        publicIntroductionQuestionId: undefined,
      }),
    ).toThrow(/Confirm/);
    const ready = applyRegistrationSettings(e, windowSettings, true);
    expect(ready.registration).toEqual(windowSettings);
    expect(ready).not.toHaveProperty("introductionTemplateId");
    expect(editionSchema.safeParse(ready).success).toBe(true);
  }
});

it("accepts explicit opt-out, rejects stale suggestions and leaves ordinary registrations alone", () => {
  const optedOut = applyRegistrationSettings(draft, {
    ...windowSettings,
    publicIntroductionQuestionId: null,
  });
  expect(optedOut.registration?.enabled).toBe(true);
  expect(optedOut).not.toHaveProperty("introductionTemplateId");
  expect(
    editionSchema.safeParse({ ...draft, introductionTemplateId: "other" })
      .success,
  ).toBe(false);
  expect(
    editionSchema.safeParse({ ...draft, registration: windowSettings }).success,
  ).toBe(false);
  expect(
    applyRegistrationSettings(edition, windowSettings).registration,
  ).toEqual(windowSettings);
});
