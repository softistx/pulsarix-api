import { ObjectId } from "mongodb";
import {
  type PublicOrganisationView,
  publicOrganisationOf,
} from "../../../core/organisations";
import {
  captchaRefused,
  keyDisabled,
  tooFast,
  unknownKey,
} from "../intake.errors";
import type { Caller, Submitted } from "../intake.types";
import { LINK_KEY, type WidgetKeyDocument } from "../models";
import { requiredFormVersion } from "../rules/public-link.rules";
import {
  MIN_FILL_MS,
  refused,
  type SubmitInput,
  submitInput,
} from "../rules/submit-input.rules";
import { reporterEmailOf } from "../utils/reports.utils";
import { decoyTickets, ticketExpiry } from "../utils/slot-tickets.utils";
import { checkedFilesOf, limitReporter } from "../utils/submit.utils";
import type { PublicIntake } from "./submit.service";
import { fileReport } from "./submit-report.service";
import { offeredForms, type PublicForm } from "./widget-form.service";

// The public side of a form's link (issue #454): the door of `fl_live_` keys,
// which the UI's server alone calls (routes/public-graphql.routes.ts). A widget
// key is unknown here, as a link is to the widget's calls.

export interface PublicFormLinkView {
  organisationName: string;
  organisation: PublicOrganisationView;
  projectName: string;
  form: PublicForm | null;
  // Whether a request can be sent.
  open: boolean;
}

// The address counted first, then the live link.
async function linkOf(
  intake: PublicIntake,
  publicKey: string,
  caller: Pick<Caller, "ip">,
): Promise<WidgetKeyDocument> {
  await intake.guardAddress(caller.ip);
  if (!LINK_KEY.test(publicKey)) throw unknownKey();
  const key = await intake.deps.core.db.widgetKeys.findFirst({
    publicKey,
    kind: "link",
    revokedAt: null,
  });
  if (!key) throw unknownKey();
  return key;
}

// The link's project and its form, null when no request can be sent: the link
// turned off, the project archived, the form unlinked, archived or unpublished.
async function stateOf(
  intake: PublicIntake,
  key: WidgetKeyDocument,
  language: Caller["language"],
) {
  const mongo = await intake.databaseOf(key);
  const project = await mongo.db.projects.findById(key.projectId);
  const [form = null] =
    key.active && project && !project.archivedAt
      ? await offeredForms(mongo, key, language)
      : [];
  return { project, form };
}

// The link's organisation and project: `unknownKey` when either is gone.
async function ownerOf(intake: PublicIntake, key: WidgetKeyDocument) {
  const organisationId = key.organisationId.toHexString();
  const tenant = await intake.deps.tenancy.resolve(organisationId);
  const organisation = await intake.deps.core.db.organisations.findById(
    key.organisationId,
  );
  if (!tenant || !organisation) throw unknownKey();
  return { organisationId, organisation };
}

// Whose logo the link's page shows: a link turned off included, as the page
// still answers it.
export async function linkOrganisation(
  intake: PublicIntake,
  publicKey: string,
  ip: string,
): Promise<string> {
  const key = await linkOf(intake, publicKey, { ip });
  const mongo = await intake.databaseOf(key);
  if (!(await mongo.db.projects.findById(key.projectId))) throw unknownKey();
  return (await ownerOf(intake, key)).organisationId;
}

export async function publicFormLink(
  intake: PublicIntake,
  publicKey: string,
  caller: Caller,
): Promise<PublicFormLinkView> {
  const key = await linkOf(intake, publicKey, caller);
  intake.touch(key);
  const { project, form } = await stateOf(intake, key, caller.language);
  if (!project) throw unknownKey();
  const { organisation } = await ownerOf(intake, key);
  return {
    organisationName: organisation.name,
    organisation: publicOrganisationOf(organisation),
    projectName: project.name,
    form,
    open: !!form,
  };
}

export async function publicFormChallenge(
  intake: PublicIntake,
  publicKey: string,
  caller: Caller,
) {
  const key = await linkOf(intake, publicKey, caller);
  return intake.deps.captcha.challenge(key.publicKey);
}

// The widget's submission through the link: the same limits, input, honeypot
// and fill time, then the captcha, spent only by a request about to be stored.
export async function submitPublicForm(
  intake: PublicIntake,
  publicKey: string,
  given: SubmitInput,
  captcha: { token: string; nonce: string },
  caller: Caller,
): Promise<Submitted> {
  const key = await linkOf(intake, publicKey, caller);
  await intake.limit((l) => l.intakeIpKey, { ip: caller.ip, publicKey });
  await intake.limit((l) => l.intakeKey, { publicKey });
  if (!key.active) throw keyDisabled();
  const parsed = submitInput.safeParse(given);
  if (!parsed.success) refused(parsed.error);
  const report = requiredFormVersion(parsed.data);
  const email = reporterEmailOf(null, report);
  await limitReporter(intake, key, email);
  const files = checkedFilesOf(intake, key, report.files);
  if (report.website) {
    const reportId = new ObjectId().toHexString();
    const expiry = ticketExpiry(intake.now());
    const secret = intake.deps.ticketSecret;
    const decoys = decoyTickets(secret, key, reportId, files, expiry, true);
    return { reportId, tracking: !!email, files: decoys };
  }
  if (report.filledInMs < MIN_FILL_MS) throw tooFast();
  if (!(await stateOf(intake, key, caller.language)).form) throw keyDisabled();
  return fileReport(intake, key, {
    report,
    email,
    files,
    caller,
    identity: null,
    link: {
      beforeStore: async () => {
        const solved = await intake.deps.captcha.verify(publicKey, captcha);
        if (!solved) throw captchaRefused();
      },
    },
  });
}
