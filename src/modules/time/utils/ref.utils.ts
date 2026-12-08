import type { LinkTimer } from "@softistx/chronix-react/server";
import { env } from "../../../config/env";

// The kind of reference pulsarix gives chronix for an issue.
export const ISSUE = "issue";

// The issue as chronix references it (§3 `ExternalRefInput`): its stable id, a
// label that survives a move or a delete, and a deep link back.
export function refOf(issue: { id: string; key: string; title: string }) {
  return {
    kind: ISSUE,
    id: issue.id,
    label: `${issue.key} ${issue.title}`,
    // An issue key is `<project key>-<number>`; the UI opens it under its project.
    url: `${env.UI_ORIGIN}/projects/${issue.key.slice(0, issue.key.lastIndexOf("-"))}/issues/${issue.key}`,
  };
}

// Whether this chronix timer runs on this issue (false for no timer, one with
// no reference, or one on another kind of reference or issue).
export function isOnIssue(
  timer: LinkTimer | null | undefined,
  issueId: string,
): boolean {
  const ref = timer?.externalRef;
  return Boolean(timer) && ref?.kind === ISSUE && ref.id === issueId;
}
