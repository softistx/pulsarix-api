import { describe, expect, test } from "bun:test";
import { isNonNullType } from "graphql";
import { schema } from "./schema";

// The mutations that act inside one project. Each takes `projectId: ID!`, so a
// client that leaves it out is refused by the schema before any resolver runs
// (a write path never falls back to "any project").
const PROJECT_WRITES = [
  "acceptClientReport",
  "addComment",
  "closeSprint",
  "createIssuesFromClientReport",
  "createSprint",
  "declineClientReport",
  "deleteAttachment",
  "deleteComment",
  "deleteIssue",
  "deleteLabel",
  "deleteSprint",
  "deleteStatus",
  "editComment",
  "generateWidgetIdentitySecret",
  "linkClientReport",
  "logIssueTime",
  "moveIssue",
  "planIssues",
  "reorderStatuses",
  "renewFormPublicLink",
  "replyToClientReport",
  "revokeWidgetKey",
  "rotateWidgetKey",
  "setFormPublicLink",
  "startIssueTimer",
  "startSprint",
  "stopIssueTimer",
  "unlinkClientReport",
  "unwatchIssue",
  "updateIssue",
  "updateIssues",
  "updateLabel",
  "updateSprint",
  "updateStatus",
  "updateWidgetKey",
  "watchIssue",
];

const mutations = schema.getMutationType()?.getFields() ?? {};

describe("the project of the writes, in the built schema", () => {
  test.each(PROJECT_WRITES)("%s takes a required projectId", (name) => {
    const arg = mutations[name]?.args.find((a) => a.name === "projectId");
    expect(arg, `${name} has no projectId argument`).toBeDefined();
    expect(isNonNullType(arg?.type)).toBe(true);
  });

  test("no mutation takes an optional projectId", () => {
    const optional = Object.values(mutations)
      .filter((field) =>
        field.args.some(
          (a) => a.name === "projectId" && !isNonNullType(a.type),
        ),
      )
      .map((field) => field.name);
    expect(optional).toEqual([]);
  });
});
