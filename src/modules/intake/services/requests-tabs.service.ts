import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { projectNotFound } from "../../projects/public";
import type { IntakeMongo } from "../intake.types";
import type { ReportState } from "../models";
import {
  COUNT_ACCUMULATORS,
  type CountRow,
  countsOf,
  type RequestCounts,
} from "../utils/counts.utils";
import { type FormScope, formScopeFilter } from "../utils/form-scope.utils";
import { projectOf } from "./requests-inbox.service";

// The request tabs of a project (plan §22.2): a form with a tab of its own
// takes its requests out of the default "Demandes" tab, and keeps the tab
// after it is unlinked while it still holds requests.

// The project's links that give their form a tab, unlinked ones included.
const tabLinks = (mongo: IntakeMongo, projectId: ObjectId) =>
  mongo.db.projectForms.findMany({
    filter: { projectId, tab: { $ne: null } },
    sort: { "tab.order": 1, _id: 1 },
  });

// The filters of a form scope, within `projectId` when it is set.
export async function formFilters(
  mongo: IntakeMongo,
  projectId: ObjectId | null,
  scope: FormScope | null | undefined,
): Promise<Record<string, unknown>[]> {
  if (scope?.defaultTab !== true) return formScopeFilter(scope);
  if (!projectId) {
    throw invalid([{ path: "projectId", code: "validation.errors.required" }]);
  }
  const links = await tabLinks(mongo, projectId);
  return formScopeFilter(
    scope,
    links.map((link) => link.formId.toHexString()),
  );
}

export interface RequestFormTab {
  formId: string;
  name: string;
  processing: "ticket" | "request";
  tab: { name: string; order: number };
  linked: boolean;
  counts: RequestCounts;
}

export interface RequestTabs {
  defaultTab: RequestCounts;
  forms: RequestFormTab[];
}

// Every tab's counts from one aggregation of the project's requests.
export async function requestTabs(
  mongo: IntakeMongo,
  projectId: string,
): Promise<RequestTabs> {
  const project = await projectOf(mongo, projectId);
  if (!project) throw projectNotFound();
  const [links, groups] = await Promise.all([
    tabLinks(mongo, project),
    mongo.db.clientReports.raw
      .aggregate([
        { $match: { projectId: project, erasedAt: null } },
        {
          $group: {
            _id: { formId: "$form.formId", state: "$state" },
            ...COUNT_ACCUMULATORS,
          },
        },
      ])
      .toArray() as Promise<
      Array<{
        _id: { formId?: string | null; state: ReportState };
        count: number;
        waiting: number;
      }>
    >,
  ]);
  const forms = await mongo.db.forms.findMany({
    filter: { _id: { $in: links.map((link) => link.formId) } },
    limit: Math.max(links.length, 1),
  });
  const byId = new Map(forms.map((form) => [form.id, form]));
  const own = new Set(links.map((link) => link.formId.toHexString()));
  const rows = groups.map(
    ({ _id, count, waiting }): CountRow & { formId: string } => ({
      formId: _id.formId ?? "",
      state: _id.state,
      count,
      waiting,
    }),
  );
  return {
    defaultTab: countsOf(rows.filter((row) => !own.has(row.formId))),
    forms: links.flatMap((link) => {
      const formId = link.formId.toHexString();
      const counts = countsOf(rows.filter((row) => row.formId === formId));
      const linked = !link.unlinkedAt;
      if (!link.tab || (!linked && counts.total === 0)) return [];
      const form = byId.get(formId);
      return [
        {
          formId,
          name: form?.name ?? "",
          processing: form?.processing ?? "ticket",
          tab: link.tab,
          linked,
          counts,
        },
      ];
    }),
  };
}
