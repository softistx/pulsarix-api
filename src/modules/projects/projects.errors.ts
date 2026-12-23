import { fail } from "../../core/shared/errors";

export const projectNotFound = () =>
  fail("projects.errors.not-found", { status: 404 });

// An archived project is read-only: every write on it (workflow, labels,
// fields, templates, settings, issues, comments, files) is refused (409).
// Reading and `unarchiveProject` stay allowed. The code is the issues module's
// (registered and worded there), which was the first to refuse.
export const projectArchived = () =>
  fail("issues.errors.project-archived", { status: 409 });

export const keyTaken = (key: string) =>
  fail("projects.errors.key-taken", {
    params: { key },
    status: 409,
    field: "key",
  });

// The key is one of the keys another project had before: its old links must
// keep pointing at that project.
export const keyReserved = (key: string) =>
  fail("projects.errors.key-reserved", {
    params: { key },
    status: 409,
    field: "key",
  });

export const statusNotFound = () =>
  fail("projects.errors.status-not-found", { status: 404 });

export const statusNameTaken = (name: string) =>
  fail("projects.errors.status-name-taken", {
    params: { name },
    status: 409,
    field: "name",
  });

// Issues still stand on the status: move them first.
export const statusInUse = () =>
  fail("projects.errors.status-in-use", { status: 409 });

export const labelNotFound = () =>
  fail("projects.errors.label-not-found", { status: 404 });

export const labelNameTaken = (name: string) =>
  fail("projects.errors.label-name-taken", {
    params: { name },
    status: 409,
    field: "name",
  });

// A status or label sent with a `projectId` that is not its project's.
export const projectWrongProject = () =>
  fail("projects.errors.wrong-project", { status: 409, field: "projectId" });
