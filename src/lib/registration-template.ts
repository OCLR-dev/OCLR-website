import type { Edition } from "./editions";
import { HttpError } from "./http-error";

/** A copied choice is a private suggestion until reviewed in the target edition.
 * A disabled window may save it for later. An explicit null opts out. */
export function applyRegistrationSettings(
  edition: Edition,
  registration: Edition["registration"],
  confirmed = false,
): Edition {
  const next = { ...edition, registration };
  delete next.questionTemplate;
  delete next.introductionTemplateId;
  if (!registration || !edition.introductionTemplateId) return next;

  const choice = registration.publicIntroductionQuestionId;
  const id = choice === undefined ? edition.introductionTemplateId : choice;
  if (
    !id ||
    !registration.questions.some((q) => q.id === id && q.type === "text")
  )
    return next;
  if (confirmed && choice === id) return next;
  if (registration.enabled) {
    throw new HttpError(
      409,
      "Confirm the public self introduction question or select Not set before enabling registration.",
    );
  }
  next.registration = { ...registration, publicIntroductionQuestionId: null };
  next.introductionTemplateId = id;
  return next;
}
