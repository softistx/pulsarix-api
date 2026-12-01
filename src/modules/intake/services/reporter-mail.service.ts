import { listUnsubscribe } from "@softistx/mail";
import { ObjectId } from "mongodb";
import { SYSTEM_ACTOR } from "../../../core/shared/actors";
import { withoutMarkers } from "../../comments/public";
import { reporterMail } from "../intake.mail";
import type {
  IntakeMongo,
  ReporterMailDeps,
  ReporterMailJob,
  ReporterMailOutcome,
} from "../intake.types";
import { UNSUBSCRIBE_PATH, unsubscribeToken } from "../intake.unsubscribe";
import type { ClientReportDocument } from "../models";
import { clip, hostPageLink, wantsMail } from "../utils/mail.utils";
import { openTrackingToken } from "./identity.service";
import { publicStateOf } from "./public-state.service";
import { repliesOf } from "./replies.service";

// The most replies one e-mail reads out; the rest are counted.
export const MAIL_LISTED = 5;
const MAIL_FETCH = 200;

// The idempotency key of one reporter mail: the report, the state it follows, the state it tells
// and the time of the last reply it lists (ids and numbers only, no address).
export function reporterMailKey(
  reportId: string,
  from: string,
  state: string,
  through: Date | null | undefined,
): string {
  return `reporter-mail/${reportId}/${from}/${state}/${through?.getTime() ?? 0}`;
}

// Mails the reporter what changed since the last e-mail and marks it mailed.
// "skipped": the report is gone, erased, has no address or turned e-mails off;
// "nothing": no public reply and no state change since the last one. A mail
// that fails throws, and the queue retries the job; the retries share one
// idempotency key (reporterMailKey), so a retry after a failure between the
// send and the mark does not mail twice on bumail (SMTP ignores the key: it may).
export async function sendReporterMail(
  deps: ReporterMailDeps,
  job: ReporterMailJob,
): Promise<ReporterMailOutcome> {
  if (!/^[0-9a-f]{24}$/.test(job.reportId)) return "skipped";
  const mongo = (await deps.mongo(job.organisationId)).as(SYSTEM_ACTOR);
  const report = await mongo.db.clientReports.findById(
    new ObjectId(job.reportId),
  );
  if (!report?.email || !wantsMail(report)) return "skipped";
  const email = report.email;

  const replies = await repliesOf(mongo, report, {
    after: report.mailedThrough,
    limit: MAIL_FETCH,
  });
  const state = await publicStateOf(mongo, report);
  const changed = state !== (report.mailedState ?? "received");
  if (replies.length === 0 && !changed) return "nothing";

  const unsubscribe = `${deps.uiOrigin}${UNSUBSCRIBE_PATH}/${unsubscribeToken(
    deps.secret,
    job.organisationId,
    report.id,
  )}`;
  const mail = await mailOf(deps, mongo, report, {
    replies,
    state,
    changed,
    unsubscribe,
  });
  const through = replies.at(-1)?.createdAt ?? report.mailedThrough;
  await deps.mailer.send({
    from: deps.from,
    to: { name: email, address: email },
    // Every try of this mail (the queue retries a job) shares one key, so a
    // retry after the send but before the mark below cannot deliver it twice.
    // It names the report and what the mail reports: the next mail, once the
    // mark moved, has another one.
    idempotencyKey: reporterMailKey(
      report.id,
      report.mailedState ?? "received",
      state,
      through,
    ),
    ...mail,
    // RFC 8058 wants an https URL; a development origin over http sends the
    // link in the body only.
    ...(unsubscribe.startsWith("https://") && {
      headers: listUnsubscribe({ url: unsubscribe }),
    }),
  });
  await mongo.db.clientReports.update(report._id, {
    mailedState: state,
    mailedThrough: through,
  });
  return "sent";
}

// The reporter an identity token vouched for reads the replies in the e-mail
// and lands on the host page; the other one gets the tracking page.
async function mailOf(
  deps: ReporterMailDeps,
  mongo: IntakeMongo,
  report: ClientReportDocument,
  what: {
    replies: Array<{ body: string }>;
    state: Awaited<ReturnType<typeof publicStateOf>>;
    changed: boolean;
    unsubscribe: string;
  },
) {
  const { replies, state, changed, unsubscribe } = what;
  const identified = report.reporterKey !== null;
  const project = await mongo.db.projects.findById(report.projectId);
  const token =
    !identified && report.trackingTokenSealed
      ? openTrackingToken(
          report.trackingTokenSealed,
          report.widgetKeyId.toHexString(),
        )
      : null;
  const link = identified
    ? await hostPageLink(report, deps.allowedOrigins)
    : token
      ? `${deps.uiOrigin}/track/${token}`
      : null;
  return reporterMail({
    locale: report.locale,
    projectName: project?.name ?? "pulsarix",
    replies: identified
      ? replies
          .slice(0, MAIL_LISTED)
          .map((reply) => clip(withoutMarkers(reply.body)))
      : [],
    replyCount: replies.length,
    state: changed ? state : null,
    declineReason:
      changed && state === "declined" && report.declineReasonPublic
        ? report.declineReason
        : null,
    link,
    unsubscribe,
  });
}
