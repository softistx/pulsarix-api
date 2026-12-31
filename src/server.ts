import { probeKey } from "@softistx/mail-bumail";
import { app } from "./app";
import { serverAuth } from "./config/auth";
import { seedLanguagesAtBoot } from "./config/core-languages";
import { syncCoreAtBoot } from "./config/core-sync";
import { coreMongo, tenancy } from "./config/db";
import { env } from "./config/env";
import { mailConfig } from "./config/mail";
import { serverMedia } from "./config/media";
import { migrateAtBoot } from "./config/migrate-at-boot";
import { createPlatformOperators } from "./config/operators";
import { serverTranslation } from "./config/translation";
import { accessOf } from "./core/access";
import { watchLanguages } from "./core/translations/translations.reload";
import { resolveMailTransport } from "./mail/transport";
import { startAutomationWorker } from "./modules/automations/public";
import {
  serverManagers,
  startSendingSweepWorker,
  startSignedCopyWorker,
  startSignerMailWorker,
} from "./modules/documents/public";
import {
  requeueTranslations,
  startTranslationWorker,
} from "./modules/forms/public";
import {
  startFilesRetentionWorker,
  startReporterMailWorker,
  startRetentionWorker,
} from "./modules/intake/public";
import {
  startHandOverWorker,
  startNoticeDelivery,
} from "./modules/notifications/public";
import { modules } from "./modules/registry";
import { startSnapshotWorker } from "./modules/sprints/public";
import { startTimerReminderWorker } from "./modules/time-tracking/public";
import { startWorkflowWorker } from "./modules/workflow/public";

// Janus and core validators/indexes reach production here, before any request.
await syncCoreAtBoot(coreMongo);
await seedLanguagesAtBoot(coreMongo);
watchLanguages(coreMongo);
// Every organisation database to the data migrations (src/core/migrations).
await migrateAtBoot(tenancy);
// The indexes of the operators, their invitations and the platform log.
const operators = createPlatformOperators({
  auth: serverAuth(),
  restored: (organisationId) => requeueTranslations(tenancy, organisationId),
});
await operators.prepare();
await operators.log.prepare();

// A revoked or wrong bumail key would fail every mail while looking like an
// outage: mail-bumail's probeKey sends nothing from a forbidden domain and
// tells at boot (its result holds a status and bumail's code, never the key).
// An unreachable bumail or a domain not ready only warns. Only when
// MAIL_TRANSPORT=bumail.
const mailTransport = resolveMailTransport(mailConfig);
if (mailTransport.kind === "bumail") {
  const probe = await probeKey({
    url: mailConfig.bumailUrl,
    key: mailTransport.key,
    timeoutMs: 5000,
  });
  const code = probe.code ? ` (${probe.code})` : "";
  if (probe.status === "rejected") {
    console.error(
      `bumail refused the key${code}: provision a new one (BUMAIL_API_KEY_FILE)`,
    );
    process.exit(1);
  }
  if (probe.status === "unreachable")
    console.warn(`bumail unreachable at boot${code}: the key is not checked`);
  else if (probe.status === "scope")
    console.warn(`bumail key valid, sender domain not ready${code}`);
  else console.info(`bumail key valid${code}`);
}

await startNoticeDelivery();
await startHandOverWorker(tenancy);
await startAutomationWorker();
await startTimerReminderWorker();
await startWorkflowWorker();
await startTranslationWorker(serverTranslation);
startRetentionWorker(tenancy);
startReporterMailWorker(tenancy);
startFilesRetentionWorker(tenancy, serverMedia);
startSnapshotWorker(tenancy);
startSignerMailWorker(tenancy);
startSignedCopyWorker(tenancy, serverManagers(accessOf(modules)));
startSendingSweepWorker(tenancy);
// Bun closes a connection idle for 10 s by default, which cut every live
// subscription (server-sent events) between two events. 0 turns the idle
// close off; the proxy in front keeps its own timeouts.
app.listen({ port: env.PORT, idleTimeout: 0 });
console.log(`pulsarix-api listening on :${env.PORT}`);
