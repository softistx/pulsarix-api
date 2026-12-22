import type { IntakeLimits, Limiter } from "../intake.limits.types";
import { type Identity, verifyIdentity } from "../utils/identity-token.utils";

// The reporter identity of plan §19: the host's server signs a token for its
// signed-in user, the widget sends it in `x-pulsarix-identity`, and the report
// is saved under the reporter the token names.
//
//   <payload>.<signature>, both base64url
//   payload   JSON { sub, email?, name?, aud, iat, exp }
//   signature HMAC-SHA256 of the payload segment (the text as sent) with the
//             key's identity secret
//
// There is no algorithm field, so no `none` and no downgrade.

export const IDENTITY_HEADER = "x-pulsarix-identity";

// The identity step of a submission: a token that is sent must be good (a bad
// one is a 401 and nothing is kept, not a report that silently loses its
// identity), and an identified reporter is rate limited on their own key. No
// token, no change: null.
export async function identifyCaller(
  intake: {
    now(): Date;
    limit<P>(
      pick: (limits: IntakeLimits) => Limiter<P>,
      params: P,
      cost?: number,
    ): Promise<void>;
  },
  key: Parameters<typeof verifyIdentity>[1],
  token: string | null | undefined,
): Promise<Identity | null> {
  if (token === undefined || token === null) return null;
  const identity = verifyIdentity(token, key, intake.now());
  await intake.limit((l) => l.intakeReporter, {
    keyId: key.id,
    reporterKey: identity.reporterKey,
  });
  return identity;
}
