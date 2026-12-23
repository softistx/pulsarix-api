import type { IssueType } from "./issues.model";

// Why a (type, parent type) pair is refused; the codes of issues.errors.ts.
export type ParentRefusal =
  "parent-not-allowed" | "parent-type-invalid" | "parent-required";

// The parent rules (plan §20.3): an Epic has no parent; a Story, a Task or a
// Bug may have an Epic as parent; a Sub-task must have a Story, a Task or a
// Bug as parent. `parent` is the parent's type, null for no parent.
export function parentRefusal(
  type: IssueType,
  parent: IssueType | null,
): ParentRefusal | null {
  if (type === "epic") return parent === null ? null : "parent-not-allowed";
  if (type === "subTask") {
    if (parent === null) return "parent-required";
    return parent === "epic" || parent === "subTask"
      ? "parent-type-invalid"
      : null;
  }
  if (parent === null) return null;
  return parent === "epic" ? null : "parent-type-invalid";
}

// Whether giving an issue the type `to`, from `from`, breaks the link of one
// of its children: a link that was fine and no longer is. A link that already
// broke the rules is left alone.
export function breaksChildren(
  from: IssueType,
  to: IssueType,
  children: readonly IssueType[],
): boolean {
  return children.some(
    (child) =>
      parentRefusal(child, from) === null && parentRefusal(child, to) !== null,
  );
}

// The progress of an issue's children: the done ones out of all of them, the
// cancelled ones left out of every count; `points` sums their story points
// (an Epic's total) and `pointsDone` those of the done ones.
export function progressOf(
  children: readonly { category: string; points: number | null }[],
): {
  done: number;
  total: number;
  points: number;
  pointsDone: number;
} {
  const counted = children.filter((child) => child.category !== "cancelled");
  const done = counted.filter((child) => child.category === "done");
  const sum = (list: typeof counted) =>
    list.reduce((total, child) => total + (child.points ?? 0), 0);
  return {
    done: done.length,
    total: counted.length,
    points: sum(counted),
    pointsDone: sum(done),
  };
}

export interface RoadmapRange {
  start: Date | null;
  end: Date | null;
  startDerived: boolean;
  endDerived: boolean;
}

// The dates of a roadmap row (plan §20.5). Its own dates win; without them the
// start is the earliest start or due date of the `children` and the end the
// latest due date, and the flag says which one was derived. A row with none of
// either has no range (`null`), so it is listed as undated. The caller leaves
// the cancelled children out.
export function rangeOf(
  own: { start: Date | null; due: Date | null },
  children: readonly { start: Date | null; due: Date | null }[],
): RoadmapRange {
  const starts = children.flatMap((child) => child.start ?? child.due ?? []);
  const dues = children.flatMap((child) => child.due ?? []);
  const time = (date: Date) => date.getTime();
  const earliest =
    starts.length > 0 ? new Date(Math.min(...starts.map(time))) : null;
  const latest = dues.length > 0 ? new Date(Math.max(...dues.map(time))) : null;
  // A derived end never crosses an own one; an own date is never moved.
  const start = earliest && own.due && earliest > own.due ? own.due : earliest;
  const end = latest && own.start && latest < own.start ? own.start : latest;
  return {
    start: own.start ?? start,
    end: own.due ?? end,
    startDerived: own.start === null && earliest !== null,
    endDerived: own.due === null && latest !== null,
  };
}

export interface RoadmapIssue {
  category: string;
  start: Date | null;
  due: Date | null;
  points: number | null;
}

export interface RoadmapFacts extends RoadmapRange {
  done: boolean;
  progress: ReturnType<typeof progressOf>;
}

// One roadmap row from an Epic (null for the "No Epic" bucket) and its
// children: the range (the cancelled children left out of it), the progress
// and whether the Epic itself is done.
export function roadmapFacts(
  epic: RoadmapIssue | null,
  children: readonly RoadmapIssue[],
): RoadmapFacts {
  return {
    done: epic?.category === "done",
    progress: progressOf(children),
    ...rangeOf(
      { start: epic?.start ?? null, due: epic?.due ?? null },
      children.filter((child) => child.category !== "cancelled"),
    ),
  };
}
