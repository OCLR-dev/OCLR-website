import { authorizeBackupActor, backupChannelAllowed } from "../admin-backups";
import { requireBrowserSession } from "./user";

export async function requireBackupActor() {
  const actor = backupChannelAllowed() ? await requireBrowserSession() : null;
  return authorizeBackupActor(actor);
}
