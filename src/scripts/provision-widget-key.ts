import type { AppTenancy, CoreMongo, OrganisationMongo } from "../config/db";
import { SYSTEM_ACTOR } from "../core/shared/actors";
import type { WidgetKeyDocument } from "../modules/intake/models";
import { allowListOf } from "../modules/intake/rules/origins.rules";
import { WidgetKeysService } from "../modules/intake/services";
import type { ProjectDocument } from "../modules/projects/public";
import { ProjectsService } from "../modules/projects/services";
import { checkOut, writeOut } from "./provision-widget-out";

export interface ProvisionWidgetInput {
  organisation: string;
  project: string;
  projectKey?: string | undefined;
  origins: string[];
  // Left out: a new key gets files on, a reused key keeps its switch.
  files?: boolean | undefined;
  identity: boolean;
  rotateIdentity: boolean;
  out: string;
}

export interface ProvisionWidgetResult {
  projectId: string;
  projectCreated: boolean;
  keyId: string;
  publicKey: string;
  keyCreated: boolean;
  origins: string[];
  files: boolean;
  // Whether a secret was generated and written now, never the secret.
  secretWritten: boolean;
  secretKept: boolean;
}

const VOWELS = new Set(["A", "E", "I", "O", "U", "Y"]);

// The keys a project named `name` could get, best first: the first letter of
// the name and its next consonant ("Acme" gives AC, "Storefront" ST), then the
// following consonants, then 3 letters (the first three, then the first letter
// with two later consonants), at last the capitals and digits of the name.
export function projectKeyCandidates(name: string): string[] {
  const letters = name
    .normalize("NFD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
  const first = letters.slice(0, 1);
  const rest = [...letters.slice(1)];
  const consonants = [...new Set(rest.filter((c) => !VOWELS.has(c)))].filter(
    (c) => c !== first,
  );
  const triples = consonants.flatMap((a, i) =>
    consonants.slice(i + 1).map((b) => `${first}${a}${b}`),
  );
  const whole = name
    .normalize("NFD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .replace(/^[0-9]+/, "")
    .slice(0, 10);
  const candidates = [
    ...consonants.map((c) => `${first}${c}`),
    letters.slice(0, 2),
    letters.slice(0, 3),
    ...triples,
    whole,
  ].filter((key) => /^[A-Z][A-Z0-9]{1,9}$/.test(key));
  return [...new Set(candidates)];
}

// The project key a new project gets when none is given: the first of its
// candidates no project of the organisation has or had, else the last resort
// (2 to 10 characters, a letter first) the name allows.
export function projectKeyOf(
  name: string,
  taken: ReadonlySet<string> = new Set(),
): string {
  const candidates = projectKeyCandidates(name);
  const free = candidates.find((key) => !taken.has(key));
  if (free !== undefined) return free;
  const base = candidates.at(-1) ?? "PX";
  for (let n = 2; ; n++) {
    const key = `${base.slice(0, 8)}${n}`;
    if (!taken.has(key)) return key;
  }
}

const LABEL = "Widget";

// The operator's onboarding of a host app (`dist/scripts/provision-widget.js`):
// a project, its widget key and, when asked, the key's identity secret, all
// through the services the API's own mutations use, stamped SYSTEM_ACTOR.
// Idempotent: the project is found by name or key, the key by being the
// project's enabled one; origins only grow, a secret is never rotated unless
// asked. The secret goes to `--out` and nowhere else.
export async function provisionWidget(
  deps: { core: CoreMongo; tenancy: Pick<AppTenancy, "databaseOf"> },
  input: ProvisionWidgetInput,
): Promise<ProvisionWidgetResult> {
  const origins = allowListOf(input.origins);
  const kept = input.identity ? checkOut(input.out) : null;
  const slug = input.organisation.trim();
  const organisation = await deps.core.db.organisations.findFirst({ slug });
  if (!organisation) throw new Error(`organisation "${slug}" does not exist`);
  if (organisation.status !== "active") {
    throw new Error(
      `organisation "${slug}" is ${organisation.status}, not active`,
    );
  }
  const organisationId = organisation._id.toHexString();
  const database = (await deps.tenancy.databaseOf(
    organisationId,
  )) as OrganisationMongo;
  const mongo = database.as(SYSTEM_ACTOR);
  // isMember is only asked when a lead is given, and this script never sets one.
  const projects = new ProjectsService(mongo as never, async () => false);
  const { project, created: projectCreated } = await projectOf(projects, input);
  const keys = new WidgetKeysService(
    deps.core.as(SYSTEM_ACTOR),
    mongo as never,
    organisationId,
  );
  const { key, created: keyCreated } = await keyOf(
    keys,
    project,
    input,
    origins,
  );
  const generate =
    input.identity && (input.rotateIdentity || !key.identitySecret);
  const secretKept = input.identity && !generate;
  let final = key;
  const lines = [`PULSARIX_PROJECT_KEY=${key.publicKey}`];
  if (generate) {
    const made = await keys.generateIdentitySecret(key.id, project.id);
    final = made.key;
    lines.push(`PULSARIX_IDENTITY_SECRET=${made.secret}`);
  } else if (kept?.key === key.publicKey && kept.secret && secretKept) {
    lines.push(kept.secret);
  }
  if (input.identity) {
    try {
      writeOut(input.out, lines);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        generate
          ? `the identity secret was generated but could not be written (${reason}); run again with --rotate-identity`
          : reason,
      );
    }
  }
  return {
    projectId: project.id,
    projectCreated,
    keyId: final.id,
    publicKey: final.publicKey,
    keyCreated,
    origins: final.allowedOrigins,
    files: final.attachmentsEnabled,
    secretWritten: Boolean(generate),
    secretKept,
  };
}

async function projectOf(
  projects: ProjectsService,
  input: ProvisionWidgetInput,
): Promise<{ project: ProjectDocument; created: boolean }> {
  const name = input.project.trim();
  const given = input.projectKey?.trim().toUpperCase();
  const all = await projects.list(false);
  const byName = all.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const byKey =
    given === undefined ? undefined : all.find((p) => p.key === given);
  if (byName && byKey && byName.id !== byKey.id) {
    throw new Error(
      `--project "${name}" is ${byName.key} but --project-key ${given} is "${byKey.name}": two different projects`,
    );
  }
  const found = byName ?? byKey;
  if (found) return { project: found, created: false };
  const taken = new Set(
    (await projects.list(true)).flatMap((p) => [
      p.key,
      ...(p.previousKeys ?? []),
    ]),
  );
  const project = await projects.create({
    key: given ?? projectKeyOf(name, taken),
    name,
  });
  return { project, created: true };
}

async function keyOf(
  keys: WidgetKeysService,
  project: ProjectDocument,
  input: ProvisionWidgetInput,
  origins: string[],
): Promise<{ key: WidgetKeyDocument; created: boolean }> {
  const existing = (await keys.list(project.id)).find((k) => k.active);
  if (!existing) {
    const key = await keys.create({
      projectId: project.id,
      label: LABEL,
      allowedOrigins: origins,
      attachmentsEnabled: input.files ?? true,
    });
    return { key, created: true };
  }
  const union = [...new Set([...existing.allowedOrigins, ...origins])];
  const changed =
    union.length !== existing.allowedOrigins.length ||
    (input.files !== undefined && existing.attachmentsEnabled !== input.files);
  if (!changed) return { key: existing, created: false };
  const key = await keys.update(
    existing.id,
    {
      allowedOrigins: union,
      attachmentsEnabled: input.files ?? existing.attachmentsEnabled,
    },
    project.id,
  );
  return { key, created: false };
}
