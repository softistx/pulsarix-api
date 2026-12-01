import { parseArgs } from "node:util";
import type { ProvisionWidgetInput } from "./provision-widget-key";

// The operator's widget onboarding, run in the api container:
//
//   bun dist/scripts/provision-widget.js --organisation acme --project "Acme app" \
//     --origin https://app.acme.test [--origin …] [--project-key ACME] \
//     [--files on|off] --identity --out /run/secrets/pulsarix.env
//
// Finds or makes the project and its widget key (SYSTEM_ACTOR), unions the
// origins, and with --identity writes PULSARIX_PROJECT_KEY (and the identity
// secret, when one is generated now) to --out, mode 0600. The secret is never
// printed. Safe to run again; --rotate-identity forces a new secret.

export const usage =
  "usage: bun dist/scripts/provision-widget.js --organisation <slug> --project <name> [--project-key <KEY>] --origin <https://…> [--origin …] [--files on|off] --identity [--rotate-identity] --out <path>";

export function parseProvisionArgs(argv: string[]): ProvisionWidgetInput {
  const { values } = parseArgs({
    args: argv,
    options: {
      organisation: { type: "string" },
      project: { type: "string" },
      "project-key": { type: "string" },
      origin: { type: "string", multiple: true },
      files: { type: "string" },
      identity: { type: "boolean", default: false },
      "rotate-identity": { type: "boolean", default: false },
      out: { type: "string" },
    },
    strict: true,
  });
  const origins = values.origin ?? [];
  const missing = [
    !values.organisation?.trim() && "--organisation",
    !values.project?.trim() && "--project",
    origins.length === 0 && "--origin",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new Error(`missing ${missing.join(", ")}\n${usage}`);
  }
  if (
    values.files !== undefined &&
    values.files !== "on" &&
    values.files !== "off"
  ) {
    throw new Error(`--files "${values.files}" is not on or off\n${usage}`);
  }
  const identity = values.identity || values["rotate-identity"];
  if (identity && !values.out?.trim()) {
    throw new Error(`--identity needs --out\n${usage}`);
  }
  if (!identity && values.out) {
    throw new Error(`--out is only used with --identity\n${usage}`);
  }
  return {
    organisation: (values.organisation as string).trim(),
    project: (values.project as string).trim(),
    projectKey: values["project-key"],
    origins,
    files: values.files === undefined ? undefined : values.files === "on",
    identity,
    rotateIdentity: values["rotate-identity"],
    out: values.out?.trim() ?? "",
  };
}

async function main() {
  const input = parseProvisionArgs(Bun.argv.slice(2));
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, coreMongo, tenancy } = await import("../config/db");
  const { provisionWidget } = await import("./provision-widget-key");
  try {
    const r = await provisionWidget({ core: coreMongo, tenancy }, input);
    console.log(
      [
        `project ${r.projectId} ${r.projectCreated ? "created" : "reused"}`,
        `widget key ${r.publicKey} (${r.keyId}) ${r.keyCreated ? "created" : "reused"}`,
        `origins: ${r.origins.join(", ")}`,
        `screenshots and files: ${r.files ? "on" : "off"}`,
        `identity secret written: ${r.secretWritten ? "yes" : "no"}`,
      ].join("\n"),
    );
    if (r.secretKept) {
      console.log(
        "notice: the key already has an identity secret, kept; the operator must already hold it (--rotate-identity makes a new one)",
      );
    }
  } finally {
    await closeDatabases();
  }
}

if (import.meta.main) {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
