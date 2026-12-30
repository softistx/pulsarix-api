import { tenancy } from "../src/config/db";
import { createPlatformOperators } from "../src/config/operators";
import { requeueTranslations } from "../src/modules/forms/public";
import { type AuthApp, proveEmail, signedUp } from "./auth";

export const operatorsOf = (kit: AuthApp) =>
  createPlatformOperators({
    auth: kit.auth,
    restored: (organisationId) => requeueTranslations(tenancy, organisationId),
  });

// A new account made an operator the way the server command does it: no
// membership anywhere.
export async function operatorAccount(
  kit: AuthApp,
  role: "owner" | "admin" | "viewer",
) {
  const account = await signedUp(kit, `Operator ${role}`);
  await proveEmail(kit, account.email);
  await operatorsOf(kit).grant({ email: account.email, role });
  return account;
}

export const Suspend = `mutation($id: ID!, $reason: String) {
  suspendOrganisation(id: $id, reason: $reason) { id suspendedAt suspensionReason }
}`;
export const Restore = `mutation($id: ID!) {
  restoreOrganisation(id: $id) { id suspendedAt }
}`;
