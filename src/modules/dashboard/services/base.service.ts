import type { ModuleMongo } from "../../../config/db";
import type { RunningSprint } from "../../sprints/public";
import type { Base, FigureRow } from "../dashboard.types";
import { baseOf, byName, figuresPipeline, rowsById } from "../dashboard.utils";
import { newReportsOf, sprintsOf } from "./figures.service";

export type { Base };

export type DashboardMongo = ModuleMongo<"dashboard">;

// The parent of the `Dashboard` fields: the request's scope and the day.
export interface DashboardParent {
  mongo: DashboardMongo;
  viewerId: string;
  timeZone: string;
  today: string;
  startOfToday: Date;
  base: () => Promise<Base>;
  // The figures of every project, by project id; one aggregation per request,
  // shared by `projects` and `triage`.
  rows: () => Promise<Map<string, FigureRow>>;
  // The running sprints and the new reports by project id, once per request.
  sprints: () => Promise<Map<string, RunningSprint>>;
  newReports: () => Promise<Map<string, number>>;
}

async function readBase(mongo: DashboardMongo): Promise<Base> {
  const found = await mongo.db.projects.findMany({
    filter: { archivedAt: null },
  });
  const projects = byName(found);
  const list = await mongo.db.statuses.findMany({
    filter: { projectId: { $in: projects.map((p) => p._id) } } as never,
  });
  return baseOf(projects, list);
}

async function readRows(
  scope: Omit<DashboardParent, "base" | "rows" | "sprints" | "newReports">,
  base: Base,
): Promise<Map<string, FigureRow>> {
  if (base.openIds.length === 0) return new Map();
  const pipeline = figuresPipeline(
    base.projects.map((p) => p._id),
    base.openIds,
    base.triageIds,
    scope.startOfToday,
  );
  const rows = (await scope.mongo.db.issues.raw
    .aggregate(pipeline)
    .toArray()) as FigureRow[];
  return rowsById(rows);
}

export function dashboardParent(
  scope: Omit<DashboardParent, "base" | "rows" | "sprints" | "newReports">,
): DashboardParent {
  let base: Promise<Base> | undefined;
  let rows: Promise<Map<string, FigureRow>> | undefined;
  let sprints: Promise<Map<string, RunningSprint>> | undefined;
  let newReports: Promise<Map<string, number>> | undefined;
  const readBaseOnce = () => (base ??= readBase(scope.mongo));
  const parent: DashboardParent = {
    ...scope,
    sprints: () => (sprints ??= sprintsOf(parent)),
    newReports: () => (newReports ??= newReportsOf(parent)),
    base: readBaseOnce,
    rows: () => (rows ??= readBaseOnce().then((b) => readRows(scope, b))),
  };
  return parent;
}
