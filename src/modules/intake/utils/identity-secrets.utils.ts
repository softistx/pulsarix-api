import { randomBytes } from "node:crypto";
import { parseSealingKeys, sealerFor } from "@softistx/janus";
import { env } from "../../../config/env";

// The secret is sealed before any store sees it: janus `sealerFor` under the
// application's sealing keys (TOTP_KEYS), bound to the widget key's id, so a
// sealed secret copied onto another key does not open. Built once, at first use.
const PURPOSE = "pulsarix:widget-identity-secret";
let cached: ReturnType<typeof sealerFor> | undefined;
const sealer = () => {
  cached ??= sealerFor(
    parseSealingKeys(env.TOTP_KEYS, { where: "TOTP_KEYS" }),
    PURPOSE,
  );
  return cached;
};

// 256 random bits, as the host copies them once.
export const newIdentitySecret = () => randomBytes(32).toString("base64url");

export const sealIdentitySecret = (plain: string, keyId: string) =>
  sealer().seal(keyId, plain);

// Null when the value does not open (an unknown sealing key id, a tampered
// value, a value sealed for another key).
export const openIdentitySecret = (sealed: string, keyId: string) =>
  sealer().unseal(keyId, sealed);

// The tracking token, sealed the same way, bound to the widget key (the report
// has no id yet when the token is made): the e-mails of A19 link to the
// tracking page, and only the hash of the token is otherwise kept.
export const sealTrackingToken = (token: string, keyId: string) =>
  sealer().seal(`tracking:${keyId}`, token);
export const openTrackingToken = (sealed: string, keyId: string) =>
  sealer().unseal(`tracking:${keyId}`, sealed);
