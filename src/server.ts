import { createBumailMailer } from "@softistx/mail-bumail";
import { app } from "./app";
import { syncCoreAtBoot } from "./config/core-sync";
import { coreMongo, tenancy } from "./config/db";
import { env } from "./config/env";
import { mailConfig } from "./config/mail";
import { serverMedia } from "./config/media";
import { migrateAtBoot } from "./config/migrate-at-boot";
import { probeBumailKey } from "./mail/bumail";
import { resolveMailTransport } from "./mail/transport";
import {
  startFilesRetentionWorker,
  startReporterMailWorker,
  startRetentionWorker,
} from "./modules/intake/public";
import { startDigestWorker } from "./modules/notifications/public";
import { startSnapshotWorker } from "./modules/sprints/public";

// Janus and core validators/indexes reach production here, before any request.
await syncCoreAtBoot(coreMongo);
// Every organisation database to the data migrations (src/core/migrations).
await migrateAtBoot(tenancy);

// A revoked or wrong bumail key would fail every mail while looking like an
// outage: a probe send from a forbidden domain tells at boot, and an
// unreachable bumail only warns. Only when MAIL_TRANSPORT=bumail.
const mailTransport = resolveMailTransport(mailConfig);
if (mailTransport.kind === "bumail") {
  const probe = await probeBumailKey(
    createBumailMailer({
      url: mailConfig.bumailUrl,
      key: mailTransport.key,
      from: mailConfig.from,
      timeoutMs: 5000,
    }),
  );
  if (probe.state === "rejected") {
    console.error(
      `bumail refused the key (${probe.code}): provision a new one (BUMAIL_API_KEY_FILE)`,
    );
    process.exit(1);
  }
  if (probe.state === "unreachable")
    console.warn("bumail unreachable at boot: the key is not checked");
  else console.info("bumail key valid");
}

await startDigestWorker();
startRetentionWorker(tenancy);
startReporterMailWorker(tenancy);
startFilesRetentionWorker(tenancy, serverMedia);
startSnapshotWorker(tenancy);
app.listen({ port: env.PORT });
console.log(`pulsarix-api listening on :${env.PORT}`);
