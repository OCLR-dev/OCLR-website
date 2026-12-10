import {
  registrationParticipationResponse,
  type RegistrationParticipationContext,
} from "@/app/api/_shared/registration-participation-http";
import { restoreRegistrationWrite } from "@/lib/registration-write-contract";

export function POST(
  request: Request,
  context: RegistrationParticipationContext,
) {
  return registrationParticipationResponse(
    request,
    context,
    "restore",
    restoreRegistrationWrite.maxBodyBytes,
  );
}
