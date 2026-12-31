import { createHmac, randomBytes } from "node:crypto";

// The public key of a widget: `pk_live_` and 24 random bytes (192 bits).
export const newPublicKey = () =>
  `pk_live_${randomBytes(24).toString("base64url")}`;

// A form's public link (issue #454).
export const newLinkKey = () =>
  `fl_live_${randomBytes(24).toString("base64url")}`;

// A tracking token is a secret link's token (core/shared/secret-token.ts): its
// secret is mailed once to the reporter and only its hash is stored.
export {
  hashSecret,
  newSecretToken as newTrackingToken,
  parseSecretToken as parseTrackingToken,
} from "../../../core/shared/secret-token";

// What a rate limit keys on for an e-mail address: an HMAC under the server's
// secret, so no address is written to Redis and none can be found by hashing
// guesses. The prefix keeps it apart from every other use of the secret.
export const emailDigest = (secret: string, email: string) =>
  createHmac("sha256", secret)
    .update(`pulsarix intake e-mail limit\n${email.trim().toLowerCase()}`)
    .digest("hex");
