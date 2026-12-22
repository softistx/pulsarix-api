import { fail } from "../../core/shared/errors";

export const workflowInvalid = (field: string) =>
  fail("workflow.errors.invalid", { status: 400, field });

export const workflowStale = () =>
  fail("workflow.errors.stale-version", { status: 409 });

export const statusNotInWorkflow = (status: string) =>
  fail("workflow.errors.status-not-in-workflow", {
    params: { status },
    status: 409,
  });

export const transitionNotAllowed = (from: string, to: string) =>
  fail("workflow.errors.transition-not-allowed", {
    params: { from, to },
    status: 409,
  });
