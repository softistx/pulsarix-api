import type { ObjectId } from "mongodb";
import { runningSprints } from "../../sprints/public";
import type { DashboardParent } from "./base.service";

// Every active project with its figures, zeros included, by name.
export async function projectFigures(parent: DashboardParent) {
  const base = await parent.base();
  const rows = await parent.rows();
  return base.projects.map((project) => {
    const row = rows.get(project.id);
    return {
      project,
      open: row?.open ?? 0,
      urgent: row?.urgent ?? 0,
      late: row?.late ?? 0,
    };
  });
}

// The running sprint of each project of the dashboard.
export async function sprintsOf(parent: DashboardParent) {
  const base = await parent.base();
  return runningSprints(
    parent.mongo as never,
    base.projects.map((p) => p._id),
  );
}

// The new client reports of each project, by project id.
export async function newReportsOf(parent: DashboardParent) {
  const base = await parent.base();
  const reports = (await parent.mongo.db.clientReports.raw
    .aggregate([
      {
        $match: {
          projectId: { $in: base.projects.map((p) => p._id) },
          state: "new",
          erasedAt: null,
        },
      },
      { $group: { _id: "$projectId", n: { $sum: 1 } } },
    ])
    .toArray()) as { _id: ObjectId; n: number }[];
  return new Map(reports.map((r) => [r._id.toHexString(), r.n]));
}

// The projects with a triage issue or a new client report.
export async function triageBacklog(parent: DashboardParent) {
  const base = await parent.base();
  const rows = await parent.rows();
  const newReports = await newReportsOf(parent);
  return base.projects
    .map((project) => ({
      project,
      issues: rows.get(project.id)?.triage ?? 0,
      newReports: newReports.get(project.id) ?? 0,
    }))
    .filter((row) => row.issues > 0 || row.newReports > 0);
}
