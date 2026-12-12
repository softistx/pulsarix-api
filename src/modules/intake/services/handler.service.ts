import type { ObjectId } from "mongodb";
import type { LiveProfiles } from "../../../core/auth/live-profile";
import type { LiveProfile } from "../../../core/auth/profile";
import type { ClientReportDocument } from "../models";
import { currentHandler, type JournalRow } from "../rules";
import { avatarPathOf, firstNameOf } from "../utils/handler.utils";
import { linkedIssueIds } from "./linked-reports.service";
import type { IntakeMongo, PublicIntake } from "./submit.service";

// Who handles a request, as its reporter reads it (plan §19): the member most
// recently assigned to one of its linked issues, by first name and picture
// only, else the organisation. The names come live from Clavix (the app keeps
// no copy of an identity); when Clavix cannot answer, the organisation stands
// in rather than a stored name.

export interface PublicHandler {
  name: string;
  // The member's picture on the app's /media route; null for the organisation.
  avatarUrl: string | null;
  isOrganisation: boolean;
}

// What the handler's name is read from: the organisation's name, once per
// session, and the live profiles (absent in a spec that has none).
export interface HandlerSource {
  organisation(): Promise<string>;
  profiles: LiveProfiles | undefined;
}

export function handlerSourceOf(
  intake: PublicIntake,
  organisationId: string,
): HandlerSource {
  let name: Promise<string> | undefined;
  return {
    profiles: intake.deps.profiles,
    organisation: () => {
      name ??= intake.deps.core.db.organisations
        .findById(organisationId)
        .then((found) => found?.name ?? "");
      return name;
    },
  };
}

// The journal rows of some issues that touch one of `fields`, oldest first.
export async function journalOf(
  mongo: IntakeMongo,
  issueIds: readonly ObjectId[],
  fields: readonly string[],
): Promise<JournalRow[]> {
  if (issueIds.length === 0) return [];
  const rows = await mongo.db.activities.findMany({
    filter: {
      issueId: { $in: [...issueIds] },
      "changes.field": { $in: [...fields] },
    },
    sort: { _id: 1 },
    limit: 10_000,
  });
  return rows.map((row) => ({
    issueId: row.issueId?.toHexString() ?? "",
    at: row.at,
    changes: row.changes,
  }));
}

// A member by first name and picture, or the organisation when the profile
// has no usable name.
export async function handlerOf(
  source: HandlerSource,
  accountId: string | null,
  profiles: ReadonlyMap<string, LiveProfile>,
): Promise<PublicHandler> {
  const profile = accountId ? profiles.get(accountId) : undefined;
  const name = profile ? firstNameOf(profile) : null;
  if (accountId && profile && name) {
    return {
      name,
      avatarUrl: avatarPathOf(accountId, profile),
      isOrganisation: false,
    };
  }
  return {
    name: await source.organisation(),
    avatarUrl: null,
    isOrganisation: true,
  };
}

// The handler of each of the reports, keyed by report id: one read of the
// links, one of the issues, one of the journal, one of the profiles.
export async function handlersOf(
  mongo: IntakeMongo,
  source: HandlerSource,
  reports: readonly ClientReportDocument[],
): Promise<Map<string, PublicHandler>> {
  const linked = await linkedIssueIds(mongo, reports);
  const issueIds = [...linked.values()].flat();
  const issues = issueIds.length
    ? await mongo.db.issues.findMany({
        filter: { _id: { $in: issueIds } },
        limit: issueIds.length,
      })
    : [];
  const rows = await journalOf(mongo, issueIds, ["assigneeId"]);
  const assignee = new Map(issues.map((issue) => [issue.id, issue.assigneeId]));
  const accounts = new Map(
    reports.map((report) => [
      report.id,
      currentHandler(
        new Map(
          (linked.get(report.id) ?? []).map((id) => [
            id.toHexString(),
            assignee.get(id.toHexString()) ?? null,
          ]),
        ),
        rows,
      ),
    ]),
  );
  const wanted = [...accounts.values()].filter(
    (id): id is string => id !== null,
  );
  const profiles = source.profiles
    ? await source.profiles.profiles(wanted)
    : new Map();
  return new Map(
    await Promise.all(
      reports.map(
        async (report) =>
          [
            report.id,
            await handlerOf(source, accounts.get(report.id) ?? null, profiles),
          ] as const,
      ),
    ),
  );
}
