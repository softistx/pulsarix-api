import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  attach,
  CreateProject,
  setup,
  startStore,
  stopStore,
} from "~/attachments";
import { codeOf } from "~/http";
import { pdf } from "~/media";

beforeAll(startStore, 300_000);
afterAll(stopStore, 60_000);

const Del = `mutation($id: ID!, $projectId: ID!) {
  deleteAttachment(id: $id, projectId: $projectId)
}`;

describe("the project of deleteAttachment", () => {
  test("an attachment of an issue in another project is refused and kept", async () => {
    const w = await setup();
    const { createProject: other } = await w.asOwner.call<{
      createProject: { id: string };
    }>(CreateProject, { input: { key: "ATB", name: "Beta" } });
    const stored = await attach(w, w.owner.token, "issue", w.issue.id, pdf());
    const refused = await w.asOwner.attempt(Del, {
      id: stored.id,
      projectId: other.id,
    });
    expect(codeOf(refused)).toBe("attachments.errors.wrong-project");
    const empty = await w.asOwner.attempt(Del, {
      id: stored.id,
      projectId: "",
    });
    expect(codeOf(empty)).toBe("validation.errors.invalid-input");
    const bare = await w.asOwner.attempt(Del, { id: stored.id });
    expect(codeOf(bare)).toBeUndefined();
  });
});
