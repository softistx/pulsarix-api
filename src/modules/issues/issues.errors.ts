import { fail } from "../../core/shared/errors";

export const issueNotFound = () =>
  fail("issues.errors.not-found", { status: 404 });

// The issue's project is archived: every write on its issues, comments and
// files is refused (409). The refusal is the projects module's.
export { projectArchived } from "../projects/public";

// A parent, a status or a label that is not the issue's project's, or an
// assignee that is no member, is an invalid input (`validation.errors.invalid`
// on the field); only a parent loop has its own code.
export const parentCycle = () =>
  fail("issues.errors.parent-cycle", { status: 409, field: "parentId" });

// The title or description moved on since the version the edit was made from.
export const issueStale = () =>
  fail("issues.errors.stale-version", { status: 409 });

// An issue id sent with a `projectId` that is not its project's.
export const issueWrongProject = () =>
  fail("issues.errors.wrong-project", { status: 409, field: "projectId" });

// The move names neighbours that are not in the column, or not in order.
export const badPlacement = () =>
  fail("issues.errors.bad-placement", { status: 409 });

// The parent rules (plan §20.3, issues.rules.ts): all 409, on `parentId`
// except `type-breaks-children`, which is on `type`.
export const parentNotAllowed = () =>
  fail("issues.errors.parent-not-allowed", { status: 409, field: "parentId" });

export const parentTypeInvalid = () =>
  fail("issues.errors.parent-type-invalid", { status: 409, field: "parentId" });

export const parentRequired = () =>
  fail("issues.errors.parent-required", { status: 409, field: "parentId" });

// Story points (plan §20.5): off the Fibonacci scale is 400, on an Epic or a
// Sub-task 409; both on `points`.
export const pointsOffScale = () =>
  fail("issues.errors.points-off-scale", { status: 400, field: "points" });

export const pointsNotAllowed = () =>
  fail("issues.errors.points-not-allowed", { status: 409, field: "points" });

export const typeBreaksChildren = () =>
  fail("issues.errors.type-breaks-children", { status: 409, field: "type" });

// The issue links (plan §20.7): an issue linked to itself (400, on
// `targetId`), a link that exists already, the reverse of a symmetric kind
// included (409), and a link that does not exist (404).
export const linkSelf = () =>
  fail("issues.errors.link-self", { status: 400, field: "targetId" });

export const linkExists = () =>
  fail("issues.errors.link-exists", { status: 409, field: "targetId" });

export const linkNotFound = () =>
  fail("issues.errors.link-not-found", { status: 404 });
