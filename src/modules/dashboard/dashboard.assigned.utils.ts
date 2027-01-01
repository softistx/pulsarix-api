import { startOfDayIn } from "@softistx/alxia";
import { ObjectId } from "mongodb";
import { invalid } from "../../core/shared/errors";
import { idOrInvalid } from "../../core/shared/ids";
import { wordsFilter } from "../../core/shared/search-words";
import type { Base } from "./dashboard.types";

export interface AssignedFilter {
  search?: string | null | undefined;
  projectId?: string | null | undefined;
  urgent?: boolean | null | undefined;
  inProgress?: boolean | null | undefined;
}

export type AssignedSort = "priority" | "due";

// No due date sorts after every date.
export const NO_DUE = new Date("9999-12-31T00:00:00.000Z");

const DAY_MS = 86_400_000;

const progressIds = (base: Base) =>
  [...base.statuses.values()]
    .filter((s) => s.category === "inProgress")
    .map((s) => s._id);

// The computed fields the search and the due sort read: the issue's key
// (`ABC-12`), its project's name and its due date with no date last.
export const assignedFields = (base: Base) => {
  const ids = base.projects.map((p) => p._id);
  const of = (values: string[]) => ({
    $arrayElemAt: [
      { $literal: values },
      { $indexOfArray: [ids, "$projectId"] },
    ],
  });
  return {
    ref: {
      $concat: [
        of(base.projects.map((p) => p.key)),
        "-",
        { $toString: "$number" },
      ],
    },
    projectName: of(base.projects.map((p) => p.name)),
    dueKey: { $ifNull: ["$dueDate", NO_DUE] },
  };
};

// What the search and the project narrow to.
export function scopeMatch(filter: AssignedFilter) {
  const all: Record<string, unknown>[] = [];
  if (filter.projectId) {
    all.push({
      projectId: idOrInvalid(filter.projectId, "filter.projectId"),
    });
  }
  const text = filter.search?.trim();
  if (text && text.length > 200) {
    throw invalid([
      { path: "filter.search", code: "validation.errors.out-of-range" },
    ]);
  }
  const words = text
    ? wordsFilter(text, ["title", "ref", "projectName"])
    : null;
  if (words) all.push(words);
  return all.length > 0 ? { $and: all } : {};
}

// The two quick chips, as a match of the page.
export const chipMatch = (filter: AssignedFilter, base: Base) => ({
  ...(filter.urgent && { priorityLevel: 4 }),
  ...(filter.inProgress && {
    $and: [{ statusId: { $in: progressIds(base) } }],
  }),
});

// The first instant of the day `days` after today, in the organisation's zone.
export const dayStart = (startOfToday: Date, days: number, timeZone: string) =>
  startOfDayIn(
    timeZone,
    new Date(startOfToday.getTime() + days * DAY_MS + DAY_MS / 2),
  );

const sumIf = (...tests: unknown[]) => ({
  $sum: { $cond: [{ $and: tests }, 1, 0] },
});

// One group over the searched set. `urgent` and `inProgress` ignore the chips
// (what each chip would show); the totals and due groups follow them.
export function countsGroup(
  filter: AssignedFilter,
  base: Base,
  day: { today: Date; tomorrow: Date; week: Date },
) {
  const isUrgent = { $eq: ["$priorityLevel", 4] };
  const isProgress = { $in: ["$statusId", progressIds(base)] };
  const chips = [
    filter.urgent ? isUrgent : true,
    filter.inProgress ? isProgress : true,
  ];
  const between = (from: Date, to: Date) => [
    { $gte: ["$dueKey", from] },
    { $lt: ["$dueKey", to] },
  ];
  return {
    _id: null,
    urgent: sumIf(isUrgent),
    inProgress: sumIf(isProgress),
    total: sumIf(...chips),
    overdue: sumIf(...chips, { $lt: ["$dueKey", day.today] }),
    today: sumIf(...chips, ...between(day.today, day.tomorrow)),
    nextSevenDays: sumIf(...chips, ...between(day.tomorrow, day.week)),
    later: sumIf(...chips, ...between(day.week, NO_DUE)),
    noDueDate: sumIf(...chips, { $eq: ["$dueKey", NO_DUE] }),
  };
}

export const encodeDue = (dueKey: Date, id: string, today: string) =>
  Buffer.from(JSON.stringify(["due", dueKey.getTime(), id, today])).toString(
    "base64url",
  );

// The documents strictly after a due-date cursor.
export function afterDue(cursor: string, today: string) {
  const refused = () =>
    invalid([{ path: "after", code: "validation.errors.invalid" }]);
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString());
  } catch {
    throw refused();
  }
  const [kind, due, id, day] = Array.isArray(parsed) ? parsed : [];
  if (
    kind !== "due" ||
    !Number.isSafeInteger(due) ||
    typeof id !== "string" ||
    !/^[0-9a-f]{24}$/i.test(id) ||
    day !== today
  ) {
    throw refused();
  }
  const at = new Date(due as number);
  return {
    $or: [
      { dueKey: { $gt: at } },
      { dueKey: at, _id: { $gt: new ObjectId(id) } },
    ],
  };
}
