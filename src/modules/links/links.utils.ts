import type { ObjectId } from "mongodb";
import type { IssueDocument } from "../issues/public";
import type { ProjectDocument, StatusCategory } from "../projects/public";
import type { IssueLinkDocument, LinkKind } from "./links.model";

// How a link reads from one of its issues.
export type LinkDirection =
  "blocks" | "blockedBy" | "duplicates" | "duplicatedBy" | "relatesTo";

// A link as the issue asked reads it: the other end and its direction.
export interface IssueLinkView {
  id: string;
  direction: LinkDirection;
  issue: IssueDocument;
}

// The categories that no longer hold an issue back.
const SETTLED: readonly StatusCategory[] = ["done", "cancelled"];

export const isSettled = (category: StatusCategory | undefined) =>
  category !== undefined && SETTLED.includes(category);

// The link kind that reads the same from both ends.
export const isSymmetric = (kind: LinkKind) => kind === "relatesTo";

// How a link reads from its `from` issue (`own`) or from its `to` issue.
export function directionOf(kind: LinkKind, own: boolean): LinkDirection {
  if (kind === "relatesTo") return "relatesTo";
  if (kind === "blocks") return own ? "blocks" : "blockedBy";
  return own ? "duplicates" : "duplicatedBy";
}

// The ends a link is stored with: a symmetric kind has the smaller id first.
export function ends(
  kind: LinkKind,
  from: ObjectId,
  to: ObjectId,
): { fromId: ObjectId; toId: ObjectId } {
  const swap = isSymmetric(kind) && from.toHexString() > to.toHexString();
  return swap ? { fromId: to, toId: from } : { fromId: from, toId: to };
}

// The other end of a link seen from `issueId`.
export function otherEnd(link: IssueLinkDocument, issueId: string): ObjectId {
  return link.fromId.toHexString() === issueId ? link.toId : link.fromId;
}

// What the activity says of a link, from one issue: its direction and the
// other issue's key.
export const linkText = (direction: LinkDirection, key: string) =>
  `${direction} ${key}`;

// Whether the viewer may see the issues of a project. Every project is open to
// the whole organisation for now (`visibility: organisation`); a project that
// is not hides its issues from a link's other end.
export const seenProject = (project: ProjectDocument | undefined) =>
  project !== undefined && project.visibility === "organisation";
