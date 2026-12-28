import {
  OperatorError,
  type OperatorErrorCode,
} from "@softistx/alxia-operators";
import { InvalidCursorError } from "@softistx/mongo";
import type { ErrorCode } from "../../i18n/codes";
import { fail, invalid, retryParams } from "../shared/errors";

// `not-found` is also the answer for someone who is no operator, so the
// console is told from no other address.
export const notOperator = () =>
  fail("platform.errors.not-found", { status: 404 });

export const operatorForbidden = () =>
  fail("platform.errors.forbidden", { status: 403 });

const CODE_OF: Record<OperatorErrorCode, ErrorCode> = {
  FORBIDDEN: "platform.errors.forbidden",
  NOT_FOUND: "platform.errors.not-found",
  ALREADY_OPERATOR: "platform.errors.already-operator",
  LAST_OWNER: "platform.errors.last-owner",
  ACCOUNT_NOT_FOUND: "platform.errors.account-not-found",
  ACCOUNT_DISABLED: "platform.errors.account-disabled",
  EMAIL_INVALID: "platform.errors.email-invalid",
  ROLE_INVALID: "platform.errors.role-invalid",
  EMAIL_NOT_VERIFIED: "platform.errors.email-not-verified",
  EMAIL_MISMATCH: "platform.errors.email-mismatch",
  INVITATION_INVALID: "platform.errors.invitation-invalid",
  INVITATION_NOT_PENDING: "platform.errors.invitation-not-pending",
  INVITE_TOO_SOON: "platform.errors.invite-too-soon",
  PENDING_INVITATIONS_LIMIT: "platform.errors.pending-invitations-limit",
  TENANT_SUSPENDED: "tenancy.errors.organization-suspended",
  ACCOUNTS_TIMEOUT: "platform.errors.accounts-timeout",
};

// A refusal of the package, or of the log's cursor, as the API words it; any
// other error as it is.
export function platformRefusal(error: unknown): unknown {
  if (error instanceof InvalidCursorError) {
    return invalid([{ path: "after", code: "validation.errors.invalid" }]);
  }
  if (!(error instanceof OperatorError)) return error;
  const { code, status, retryAfter } = error;
  // Only the cooldown's message names a wait.
  const params =
    code === "INVITE_TOO_SOON" ? retryParams(retryAfter ?? 60) : undefined;
  const refusal = fail(CODE_OF[code], { status, ...(params && { params }) });
  if (retryAfter !== undefined) refusal.extensions["retryAfter"] = retryAfter;
  return refusal;
}
