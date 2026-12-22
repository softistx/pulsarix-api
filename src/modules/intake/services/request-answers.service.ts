import type { ClientReportDocument } from "../models";
import { reporterAnswers } from "../utils/request-answers.utils";
import type { Scope } from "./requests-session.service";
import type { PublicIntake } from "./submit.service";
import { ownedReport } from "./thread.service";
import { scopeOf } from "./tracking.service";

// What the reporter reads of the form they answered, beside their request
// (services/requests-read.service.ts, services/tracking.service.ts).

export async function answersOfRequest(session: Scope, id: string) {
  const report: ClientReportDocument = await ownedReport(
    session.mongo,
    session.reporter,
    id,
  );
  return reporterAnswers(report);
}

export async function answersOfTracking(
  intake: PublicIntake,
  token: string,
  ip: string,
) {
  await intake.limit((l) => l.intakeTrackingIp, { ip });
  const { report } = await scopeOf(intake, token);
  return reporterAnswers(report);
}
