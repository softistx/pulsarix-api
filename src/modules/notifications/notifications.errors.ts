import { NotifyError } from "@softistx/notify";
import { fail } from "../../core/shared/errors";
import { defineCodes } from "../../i18n/define-codes";

export const notificationsCodes = defineCodes("notifications", [
  "unknown-type",
  "channel-locked",
  "invalid-preferences",
  "push-unavailable",
  "invalid-subscription",
]);

const refusals = {
  "unknown-type": ["notifications.errors.unknown-type", 400],
  "channel-locked": ["notifications.errors.channel-locked", 400],
  "invalid-argument": ["notifications.errors.invalid-preferences", 400],
  "push-unavailable": ["notifications.errors.push-unavailable", 503],
  "invalid-subscription": ["notifications.errors.invalid-subscription", 400],
} as const;

// Runs a call of the notice centre, its refusals worded as ours; a failure of
// the store is thrown as it is.
export async function refusing<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotifyError && error.code in refusals) {
      const [code, status] = refusals[error.code as keyof typeof refusals];
      throw fail(code, { status });
    }
    throw error;
  }
}
