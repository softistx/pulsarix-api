import { createHmac } from "node:crypto";
import type { ObjectId } from "mongodb";
import { serverProfiles } from "../../config/clavix";
import { type AppTenancy, coreMongo } from "../../config/db";
import { env } from "../../config/env";
import { mailer } from "../../config/mail";
import { realtime } from "../../config/redis";
import { logTransportCode } from "../../mail/bumail";
import type { Media } from "../attachments/public";
import {
  eraseAll,
  type IntakeDeps,
  type IntakeLimits,
  PublicIntake,
  purgeAllReportFiles,
  sendReporterMail,
} from "./services";
import { unsubscribeSecret } from "./utils/mail.utils";

// The key the upload tickets are signed with: INTAKE_TICKET_SECRET, else a
// key derived from API_PROXY_SECRET (always set in production), else a fixed
// development one.
export const serverTicketSecret = () =>
  env.INTAKE_TICKET_SECRET ??
  createHmac(
    "sha256",
    env.API_PROXY_SECRET ?? "pulsarix development ticket secret",
  )
    .update("pulsarix intake upload ticket")
    .digest("hex");

// The public intake as the server runs it: the core database, the given
// tenancy store, the Redis rate limits (none without Redis: the endpoint then
// refuses, 503), the server's mailer, and the live channel of the inbox.
// `overrides` is for specs: the limits and mailer a spec has no Redis or SMTP for.
export function serverIntake(
  tenancy: Pick<AppTenancy, "resolve" | "databaseOf">,
  overrides: Partial<
    Pick<IntakeDeps, "limits" | "mailer" | "log" | "profiles">
  > = {},
) {
  return new PublicIntake({
    core: coreMongo,
    tenancy,
    limits: realtime.limits as unknown as IntakeLimits | undefined,
    mailer,
    profiles: serverProfiles(),
    ...overrides,
    from: { name: "pulsarix", address: env.MAIL_FROM },
    uiOrigin: env.UI_ORIGIN,
    ticketSecret: serverTicketSecret(),
    publish: async (event) => {
      await realtime.channels.clientReportReceived.publish(event);
    },
    publishFile: async (event) => {
      await realtime.channels.clientReportFileReceived.publish(event);
    },
    publishMessage: async (event) => {
      await realtime.channels.clientReportMessageReceived.publish(event);
    },
  });
}

// Starts the worker of the nightly retention job (the server calls it once).
// Without Redis there is no queue and no job: only in development, since
// production requires REDIS_URL.
export function startRetentionWorker(
  tenancy: Pick<AppTenancy, "eachTenant">,
  log = console.warn,
) {
  const queue = realtime.queues?.intakeRetention;
  if (!queue) {
    log("no REDIS_URL: the intake retention job does not run");
    return null;
  }
  const worker = queue.work(async () => {
    await eraseAll(tenancy);
  });
  worker.on("error", (error) => log("intake retention worker", error));
  return worker;
}

// Starts the worker of the report files purge (the server calls it once). With
// no file store (S3 not configured) there is nothing to purge and no job.
export function startFilesRetentionWorker(
  tenancy: Pick<AppTenancy, "eachTenant">,
  media: Media | undefined,
  log = console.warn,
) {
  const queue = realtime.queues?.intakeFilesRetention;
  if (!queue || !media) return null;
  const worker = queue.work(async () => {
    await purgeAllReportFiles(tenancy, media);
  });
  worker.on("error", (error) => log("report files retention worker", error));
  return worker;
}

// Starts the worker that mails the reporters (the server calls it once).
// Without Redis there is no queue and no e-mail: only in development.
export function startReporterMailWorker(
  tenancy: Pick<AppTenancy, "databaseOf">,
  log = console.warn,
) {
  const queue = realtime.queues?.intakeReporterMail;
  if (!queue) {
    log("no REDIS_URL: the reporters' e-mails are not sent");
    return null;
  }
  const deps = {
    mongo: async (organisationId: string) =>
      await tenancy.databaseOf(organisationId),
    mailer,
    from: { name: "pulsarix", address: env.MAIL_FROM },
    uiOrigin: env.UI_ORIGIN,
    allowedOrigins: async (widgetKeyId: ObjectId) =>
      (await coreMongo.db.widgetKeys.findById(widgetKeyId))?.allowedOrigins ??
      [],
    secret: unsubscribeSecret(serverTicketSecret()),
  };
  const worker = queue.work(async ({ data }) => {
    try {
      await sendReporterMail(deps, data);
    } catch (error) {
      logTransportCode(log, "reporter mail failed", error);
      throw error;
    }
  });
  worker.on("error", (error) => log("reporter mail worker", error));
  return worker;
}
