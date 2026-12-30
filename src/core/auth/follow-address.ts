import { JanusError } from "@softistx/janus";
import type { Accounts } from "./accounts";

type Users = Accounts["user"];
export type LocalAccount = NonNullable<Awaited<ReturnType<Users["find"]>>>;

// The refusals a retry would meet again: the account keeps its address. Another
// account holds the new one (accounts are never merged), the schema refuses it,
// or a deactivated account would need a proved move.
const KEPT: readonly string[] = [
  "LOGIN_TAKEN",
  "USER_INVALID",
  "USER_INACTIVE",
];

// Moves the account to `email`, proved. janus refuses a plain `update` for an
// account holding a second factor or a passkey (EMAIL_CHANGE_NEEDS_PROOF): the
// move then goes through `changeEmail`, its link redeemed here, since Clavix's
// verification is the proof. It keeps the factor and mails nothing.
async function move(users: Users, user: LocalAccount, email: string) {
  try {
    const moved = await users.update(user, { email });
    return await users.setEmailVerified(moved, true);
  } catch (error) {
    if (
      !(error instanceof JanusError) ||
      error.code !== "EMAIL_CHANGE_NEEDS_PROOF"
    ) {
      throw error;
    }
    const { token } = await users.changeEmail.send(user, email);
    return users.changeEmail.confirm(token);
  }
}

// The account after a Clavix read of it: it takes Clavix's address (trimmed,
// lowercased) once Clavix says it is verified and it differs from the janus
// one. Anything else leaves the account as it is. A store failure is thrown.
export async function followAddress(
  users: Users,
  user: LocalAccount,
  remote: { email: string; emailVerified?: boolean | null } | null,
): Promise<LocalAccount> {
  if (remote?.emailVerified !== true) return user;
  const email = remote.email.trim().toLowerCase();
  if (!email || email === user.email.toLowerCase()) return user;
  try {
    return await move(users, user, email);
  } catch (error) {
    if (error instanceof JanusError && KEPT.includes(error.code)) {
      // By id and code only: never the address.
      console.warn("clavix address change not followed", {
        sub: user.id,
        code: error.code,
      });
      return user;
    }
    throw error;
  }
}
