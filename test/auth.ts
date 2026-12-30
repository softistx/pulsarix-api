import { dbOf } from "@softistx/alxia-tenancy";
import { fixedClock, scryptHasher } from "@softistx/janus";
import { totpCode } from "@softistx/janus/testing";
import {
  createMemoryMailer,
  type Mailer,
  type MemoryMailer,
} from "@softistx/mail";
import { type AppOptions, createApp } from "../src/app";
import { coreMongo } from "../src/config/db";
import { createAuth, janusViewer } from "../src/core/auth";
import type { Media } from "../src/modules/attachments/attachments.store";
import type { TranslationSetup } from "../src/modules/forms/public";
import type { PublicIntake } from "../src/modules/intake/services";
import type { ChronixLinkFactory } from "../src/modules/time/chronix.client";
import { linksIn, uiOrigin } from "./auth-links";
import { type ClavixChange, clavixOver } from "./clavix-viewer";
import { type Http, http } from "./http";

export * from "./auth-accounts";
export * from "./auth-links";

// A development sealing key, the same as .env.example's fallback.
const totpKeys = "spec:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

// The app with the REAL janus, its stores in the test core database: a memory
// mailer whose outbox a spec reads (`kit.sent` for the links in it), a fixed
// clock it moves (sessions, links and invitations expire by it), and a cheap
// hasher. Each call builds its own, so a spec moving its clock moves no other's.
// The mails nobody waits for run in `auth.background`: a spec awaits its
// `settled()` before it reads the outbox.
export function authApp(
  options: {
    mailer?: Mailer;
    media?: Media | undefined;
    intake?: PublicIntake;
    magicLink?: boolean;
    limits?: AppOptions["limits"];
    chronix?: ChronixLinkFactory;
    translation?: TranslationSetup;
    // The viewer as a Clavix resource reads it, each changing janus's: once
    // per request (`opened`), then by a stream's check (`reread`).
    clavix?: ClavixChange;
    // The live profile reader and how the pictures are fetched (fakes).
    clavixReader?: AppOptions["clavixReader"];
    pictureFetch?: typeof fetch;
  } = {},
) {
  const clock = fixedClock(Date.now());
  const outbox: MemoryMailer = createMemoryMailer();
  const auth = createAuth({
    db: dbOf(coreMongo),
    mailer: options.mailer ?? outbox,
    clock,
    hasher: scryptHasher({ cost: 10 }),
    uiOrigin,
    mailFrom: "noreply@pulsarix.test",
    totpKeys,
    magicLink: options.magicLink ?? false,
  });
  const app = createApp({
    auth,
    // The spec accounts sign in with janus's sessions; production takes only
    // Clavix's tokens (src/config/clavix.ts).
    resolveViewer: janusViewer(auth),
    ...(options.clavix && {
      clavix: clavixOver(janusViewer(auth), options.clavix),
    }),
    ...(options.clavixReader && { clavixReader: options.clavixReader }),
    ...(options.pictureFetch && { pictureFetch: options.pictureFetch }),
    ...("media" in options && { media: options.media }),
    ...(options.intake && { intake: options.intake }),
    ...("limits" in options && { limits: options.limits }),
    ...(options.chronix && { chronix: options.chronix }),
    ...(options.translation && { translation: options.translation }),
  });
  return {
    auth,
    app,
    outbox,
    clock,
    // A client sending the session `token` as a bearer, and the organisation as
    // x-organization-id when given; anonymous without a token.
    client: (
      token?: string | null,
      clientOptions: {
        organisation?: string;
        language?: string;
        fillProject?: boolean;
        headers?: Record<string, string>;
      } = {},
    ) => http({ app }, token ?? null, clientOptions),
    // The code the authenticator app shows for `secret` one step after the
    // clock (janus accepts a code once, and a step either side of its clock).
    nextCode: (secret: string) =>
      totpCode(secret, new Date(clock.now().getTime() + 30_000)),
    code: (secret: string) => totpCode(secret, clock.now()),
    async settled() {
      await auth.background.settled();
    },
    // The links delivered so far, read from the outbox.
    get sent() {
      return linksIn(outbox);
    },
  };
}

export type AuthApp = ReturnType<typeof authApp>;
export type { Http };
