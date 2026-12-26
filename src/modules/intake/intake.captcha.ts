import {
  type Challenge,
  createChallenge,
  type ReplayStore,
  verify,
} from "@softistx/captcha";
import { redisReplayStore } from "@softistx/captcha-redis";
import type { RedisClient } from "bun";
import { unavailable } from "./intake.errors";

// The proof-of-work captcha of the public forms (issue #454): a challenge bound
// to one link (`scope`), answered once.
export interface PublicCaptcha {
  challenge(scope: string): Promise<Challenge>;
  verify(
    scope: string,
    answer: { token: string; nonce: string },
  ): Promise<boolean>;
}

// Fails closed: a replay store that cannot be asked accepts nothing (503).
export function publicCaptcha(setup: {
  secret: string;
  store: ReplayStore;
  // Leading zero bits; the package's default when left out.
  difficulty?: number;
}): PublicCaptcha {
  const { secret, store, difficulty } = setup;
  return {
    challenge: (scope) =>
      createChallenge({
        secret,
        scope,
        ...(difficulty !== undefined && { difficulty }),
      }),
    verify: async (scope, { token, nonce }) => {
      try {
        return (await verify({ secret, token, nonce, store, scope })).ok;
      } catch {
        throw unavailable();
      }
    },
  };
}

// The used challenges in Redis, shared by the replicas; without Redis no answer
// can be checked.
export const sharedReplayStore = (
  client: RedisClient | undefined,
): ReplayStore =>
  client
    ? redisReplayStore(client, { prefix: "pulsarix:" })
    : { consume: () => Promise.reject(new Error("no Redis")) };
