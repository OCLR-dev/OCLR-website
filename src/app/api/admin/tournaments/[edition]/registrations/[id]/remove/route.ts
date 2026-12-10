import {
  registrationParticipationResponse,
  type RegistrationParticipationContext,
} from "@/app/api/_shared/registration-participation-http";
import { removeRegistrationWrite } from "@/lib/registration-write-contract";

export function POST(
  request: Request,
  context: RegistrationParticipationContext,
) {
  return registrationParticipationResponse(
    request,
    context,
    "remove",
    removeRegistrationWrite.maxBodyBytes,
  );
}
