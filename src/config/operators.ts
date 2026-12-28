import { clavixEnv } from "@softistx/alxia-clavix/env";
import { createOperators, createPlatformLog } from "@softistx/alxia-operators";
import { dbOf } from "@softistx/alxia-tenancy";
import type { Auth } from "../core/auth";
import { viewerOf } from "../core/auth/viewer";
import {
  operatorInvitationMail,
  type PlatformOperators,
  PlatformOrganisationsService,
} from "../core/platform";
import { coreMongo, mongoClient } from "./db";

export interface OperatorsDeps {
  auth: Auth;
  // What a restored organisation starts again.
  restored: (organisationId: string) => Promise<void>;
}

// The platform's operators, their log and the console's view of the
// organisations, over the core database. Operators are keyed by their Clavix
// account, whose subject is the account's id.
export function createPlatformOperators({
  auth,
  restored,
}: OperatorsDeps): PlatformOperators {
  const db = dbOf(coreMongo);
  const clock = () => auth.clock.now();
  const issuer = () => clavixEnv({ resource: true }).issuer;
  const log = createPlatformLog({ db, clock });
  const operators = createOperators({
    client: mongoClient,
    db,
    audit: log,
    clock,
    background: (task) => auth.background.run("an operator invitation", task),
    accounts: {
      async active(key) {
        if (key.issuer !== issuer()) return false;
        const user = await auth.accounts.user.find(key.subject);
        return !!user && user.active !== false;
      },
      async findByEmail(email) {
        const user = await auth.accounts.user.findByEmail(email);
        if (!user) return null;
        const { id, name } = viewerOf(user);
        return {
          issuer: issuer(),
          subject: id,
          email: user.email,
          emailVerified: user.emailVerified,
          name,
        };
      },
    },
    mail: {
      async invitation(message) {
        const invitee = await auth.accounts.user.findByEmail(message.email);
        const locale = (invitee && viewerOf(invitee).locale) || "en";
        await auth.mailer.send({
          to: message.email,
          from: auth.from,
          ...operatorInvitationMail(message, {
            locale,
            link: auth.links.operatorInvitation(message.token),
          }),
        });
      },
      // By id and error name only: never the address or the token.
      failed({ invitationId, error }) {
        console.warn(`operator invitation ${invitationId} not sent: ${error}`);
      },
    },
  });
  const organisations = new PlatformOrganisationsService({
    core: coreMongo,
    log,
    clock,
    restored,
    countMembers: async (organisationId) =>
      (await auth.membership.membersOf(organisationId)).length,
  });
  return { ...operators, log, organisations };
}
