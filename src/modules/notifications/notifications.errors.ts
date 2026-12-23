import { NotifyError } from "@softistx/notify";
import { fail } from "../../core/shared/errors";
import { defineCodes } from "../../i18n/define-codes";

export const notificationsCodes = defineCodes("notifications", [
  "unknown-type",
  "channel-locked",
  "invalid-preferences",
]);

const refusals = {
  "unknown-type": "notifications.errors.unknown-type",
  "channel-locked": "notifications.errors.channel-locked",
  "invalid-argument": "notifications.errors.invalid-preferences",
} as const;

// Runs a call of the notice centre, its refusals worded as ours; a failure of
// the store is thrown as it is.
export async function refusing<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotifyError && error.code in refusals) {
      throw fail(refusals[error.code as keyof typeof refusals], {
        status: 400,
      });
    }
    throw error;
  }
}
