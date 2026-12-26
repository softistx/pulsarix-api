import { createMemoryMailer } from "@softistx/mail";
import { coreMongo, tenancy } from "../src/config/db";
import type { LiveProfiles } from "../src/core/auth/live-profile";
import type { Media } from "../src/modules/attachments/public";
import type { PublicCaptcha } from "../src/modules/intake/intake.captcha";
import { serverIntake } from "../src/modules/intake/intake.server";
import {
  type IntakeLimits,
  PublicIntake,
  type ReportReceived,
} from "../src/modules/intake/services";
import { authApp, ownerWithOrganisation, uiOrigin } from "./auth";
import { countingLimits } from "./intake-limits";
import { goodReport, publicRequests } from "./intake-requests";
import { testCaptcha } from "./public-captcha";

export { countingLimits, goodReport };

export const TICKET_SECRET = "t".repeat(40);

let sites = 0;
// Each kit has an origin of its own: the keys of every spec live in one database.
const nextSite = () => {
  sites += 1;
  return `https://app${sites}.client.test`;
};

export const SubmitDocument = {
  id: "submitClientReport",
} as const;

// The project and the widget key every kit starts with.
async function seedKey(
  asOwner: ReturnType<ReturnType<typeof authApp>["client"]>,
  site: string,
) {
  const { createProject: project } = await asOwner.call<{
    createProject: { id: string };
  }>(
    `mutation($input: CreateProjectInput!) { createProject(input: $input) { id } }`,
    {
      input: { key: "ABC", name: "Alpha" },
    },
  );
  const { createWidgetKey: key } = await asOwner.call<{
    createWidgetKey: { id: string; publicKey: string };
  }>(
    `mutation($input: CreateWidgetKeyInput!) { createWidgetKey(input: $input) { id publicKey } }`,
    {
      input: {
        projectId: project.id,
        label: "Site",
        allowedOrigins: [site],
      },
    },
  );
  return { project, key };
}

// The app with its public intake over a memory mailer, a counting limiter and a
// recorded live channel; one organisation with a project and a widget key.
export async function intakeKit(
  options: {
    limits?: IntakeLimits | undefined;
    // Build the intake as the server does (`serverIntake`), so a report
    // reaches the real live channel instead of the `published` list.
    server?: boolean;
    // The file store the PUT route of the report files writes to.
    media?: Media;
    // The live Clavix profiles the handler of a request is named from.
    profiles?: LiveProfiles;
    // The public forms' captcha; a memory replay store and no work by default.
    captcha?: PublicCaptcha;
  } = {},
) {
  const site = nextSite();
  const mailer = createMemoryMailer();
  const published: ReportReceived[] = [];
  const limits = "limits" in options ? options.limits : countingLimits();
  const intake = options.server
    ? serverIntake(tenancy, {
        limits,
        mailer,
        log: () => {},
        captcha: options.captcha ?? testCaptcha(),
      })
    : new PublicIntake({
        core: coreMongo,
        tenancy,
        limits,
        mailer,
        from: { name: "pulsarix", address: "noreply@pulsarix.test" },
        uiOrigin,
        ...(options.profiles && { profiles: options.profiles }),
        ticketSecret: TICKET_SECRET,
        captcha: options.captcha ?? testCaptcha(),
        log: () => {},
        publish: async (event) => {
          published.push(event);
        },
      });
  const kit = authApp({
    intake,
    ...(options.media && { media: options.media }),
  });
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const asOwner = kit.client(owner.token, { organisation: organisation.id });
  const { project, key } = await seedKey(asOwner, site);
  return {
    site,
    kit,
    intake,
    limits,
    mailer,
    published,
    owner,
    organisation,
    project,
    key,
    asOwner,
    ...publicRequests(kit.app, site, key),
  };
}

// The key as it was stored before v2: no attachmentsEnabled, uploads or
// refusals (the mongo layer applies no schema default on read).
export const asPreV2Key = (kit: IntakeKit) =>
  coreMongo.db.widgetKeys.raw.updateOne(
    { publicKey: kit.key.publicKey },
    { $unset: { attachmentsEnabled: "", uploads: "", refusals: "" } },
    { bypassDocumentValidation: true },
  );

export type IntakeKit = Awaited<ReturnType<typeof intakeKit>>;

export const codeOfBody = (
  body: { errors?: { extensions?: Record<string, unknown> }[] } | null,
) => body?.errors?.[0]?.extensions?.["code"];
