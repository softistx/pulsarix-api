import { createHash, randomBytes } from "node:crypto";

// The token of a secret link: `<organisation id>.<secret>`, the secret being
// 256 random bits. The organisation id only tells the server which database
// to open (it is no secret and grants nothing); only the secret's SHA-256 is
// stored, so a leaked database opens no link.
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const ORGANISATION = /^[0-9a-f]{24}$/;

export const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

export function newSecretToken(organisationId: string) {
  const secret = randomBytes(32).toString("base64url");
  return {
    token: `${organisationId}.${secret}`,
    hash: hashSecret(secret),
  };
}

// The organisation and the secret's hash a token names, or null for anything
// that is not spelled like one (no database is touched for it).
export function parseSecretToken(
  token: string,
): { organisationId: string; hash: string } | null {
  const [organisationId, secret, ...rest] = token.split(".");
  if (rest.length > 0 || !organisationId || !secret) return null;
  if (!ORGANISATION.test(organisationId) || !SECRET.test(secret)) return null;
  return { organisationId, hash: hashSecret(secret) };
}
