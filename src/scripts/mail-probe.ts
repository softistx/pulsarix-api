import { runMailProbe, usage } from "./mail-probe-run";

// `bun run mail:probe <to>` (in the api container: `bun dist/scripts/mail-probe.js <to>`):
// proves the transport of MAIL_TRANSPORT sends, through the mailer the server
// builds from its own config. Sends a real e-mail: point <to> at a mailbox you
// own. Prints `ok`, `refused: <code>` or `failed: <code>`; exit 0, 1, or 2 on
// a usage error. Never prints a key.
const to = Bun.argv[2];
if (to === undefined || to.trim() === "") {
  console.error(usage);
  process.exit(2);
}

// Imported here so a usage error needs no environment.
const { mailer, mailConfig } = await import("../config/mail");
const outcome = await runMailProbe(mailer, to.trim(), mailConfig.from);
console.log(outcome.line);
process.exit(outcome.exitCode);
