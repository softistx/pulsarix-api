import {
  intakeDecoySlot,
  intakeEmail,
  intakeIpKey,
  intakeKey,
  intakeKeyReply,
  intakeOrganisation,
  intakeReadIp,
  intakeReporter,
  intakeReporterErase,
  intakeReporterRead,
  intakeReporterReply,
  intakeReporterSettle,
  intakeTrackingIp,
  intakeUploadIpKey,
  intakeUploadKey,
} from "../src/modules/intake/intake.limits";
import type { IntakeLimits, Limiter } from "../src/modules/intake/services";

// A rate limit that counts up to the production limit and then refuses, with a
// fixed wait: the same arithmetic as the real one for a spec that never waits.
function counting<P>(
  limit: number,
  key: (params: P) => string,
): Limiter<P> & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    async consume(params, cost = 1) {
      const k = key(params);
      const n = (counts.get(k) ?? 0) + cost;
      counts.set(k, n);
      return n > limit
        ? { allowed: false, retryAfter: 90_000 }
        : { allowed: true, retryAfter: 0 };
    },
  };
}

// The fourteen limits at their production values (src/modules/intake/intake.limits.ts).
export function countingLimits() {
  return {
    intakeKey: counting(
      intakeKey.limit,
      (p: { publicKey: string }) => p.publicKey,
    ),
    intakeIpKey: counting(
      intakeIpKey.limit,
      (p: { ip: string; publicKey: string }) => `${p.ip}/${p.publicKey}`,
    ),
    intakeEmail: counting(
      intakeEmail.limit,
      (p: { digest: string }) => p.digest,
    ),
    intakeOrganisation: counting(
      intakeOrganisation.limit,
      (p: { organisationId: string }) => p.organisationId,
    ),
    intakeReporter: counting(
      intakeReporter.limit,
      (p: { keyId: string; reporterKey: string }) =>
        `${p.keyId}/${p.reporterKey}`,
    ),
    intakeReporterRead: counting(
      intakeReporterRead.limit,
      (p: { keyId: string; reporterKey: string }) =>
        `${p.keyId}/${p.reporterKey}`,
    ),
    intakeReporterReply: counting(
      intakeReporterReply.limit,
      (p: { keyId: string; reporterKey: string }) =>
        `${p.keyId}/${p.reporterKey}`,
    ),
    intakeKeyReply: counting(
      intakeKeyReply.limit,
      (p: { keyId: string }) => p.keyId,
    ),
    intakeReporterSettle: counting(
      intakeReporterSettle.limit,
      (p: { keyId: string; reporterKey: string }) =>
        `${p.keyId}/${p.reporterKey}`,
    ),
    intakeReporterErase: counting(
      intakeReporterErase.limit,
      (p: { keyId: string; reporterKey: string }) =>
        `${p.keyId}/${p.reporterKey}`,
    ),
    intakeReadIp: counting(intakeReadIp.limit, (p: { ip: string }) => p.ip),
    intakeTrackingIp: counting(
      intakeTrackingIp.limit,
      (p: { ip: string }) => p.ip,
    ),
    intakeUploadIpKey: counting(
      intakeUploadIpKey.limit,
      (p: { ip: string; keyId: string }) => `${p.ip}/${p.keyId}`,
    ),
    intakeUploadKey: counting(
      intakeUploadKey.limit,
      (p: { keyId: string }) => p.keyId,
    ),
    intakeDecoySlot: counting(
      intakeDecoySlot.limit,
      (p: { slot: string }) => p.slot,
    ),
  } satisfies IntakeLimits;
}
