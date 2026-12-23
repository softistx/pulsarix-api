import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { codeOf } from "~/http";
import { CreateLabel, withProject } from "~/issues";
import { tenancy } from "../../../config/db";

const Update = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) {
    title description statusId points textVersion
  }
}`;
const Read = `query($key: String!) {
  issue(key: $key) { title description statusId textVersion }
}`;

interface Text {
  title: string;
  description: string;
  statusId: string;
  textVersion: number;
}

async function setup() {
  const base = await withProject();
  const { asOwner, project, organisation } = base;
  const made = await base.make("Title", { description: "Body" });
  const vars = { id: made.id, projectId: project.id };
  const update = async (input: Record<string, unknown>) =>
    (await asOwner.call<{ updateIssue: Text }>(Update, { ...vars, input }))
      .updateIssue;
  const attempt = async (input: Record<string, unknown>) =>
    codeOf(await asOwner.attempt(Update, { ...vars, input }));
  const read = async () =>
    (await asOwner.call<{ issue: Text }>(Read, { key: made.key })).issue;
  const mongo = await tenancy.databaseOf(organisation.id);
  return { ...base, made, update, attempt, read, mongo };
}

describe("editing an issue's text from a version", () => {
  test("an old version is refused and nothing is written, the status included", async () => {
    const { update, attempt, read, project } = await setup();
    await update({ title: "Theirs" });
    const before = await read();
    for (const input of [
      { title: "Mine" },
      { description: "Mine" },
      { title: "Theirs", description: "Mine" },
    ]) {
      expect(
        await attempt({
          ...input,
          textVersion: 0,
          statusId: project.statuses[2]?.id,
        }),
      ).toBe("issues.errors.stale-version");
    }
    expect(await read()).toEqual(before);
  });

  test("the current version passes and goes up by 1; left out, the text is overwritten", async () => {
    const { update } = await setup();
    const first = await update({ title: "Two", textVersion: 0 });
    expect(first).toMatchObject({ title: "Two", textVersion: 1 });
    const second = await update({
      title: "Three",
      description: "New",
      textVersion: 1,
    });
    expect(second.textVersion).toBe(2);
    const blind = await update({ description: "Blind" });
    expect(blind).toMatchObject({ description: "Blind", textVersion: 3 });
  });

  test("the stored text sent again is no conflict and no new version", async () => {
    const { update } = await setup();
    await update({ title: "Two", textVersion: 0 });
    const again = await update({
      title: " Two ",
      description: "Body",
      textVersion: 0,
    });
    expect(again.textVersion).toBe(1);
  });

  test("other edits keep the version and ignore the one sent", async () => {
    const { update, asOwner, project } = await setup();
    await update({ title: "Two" });
    const { createLabel } = await asOwner.call<{ createLabel: { id: string } }>(
      CreateLabel,
      { input: { projectId: project.id, name: "ui", colour: "#ff0000" } },
    );
    const edited = await update({
      statusId: project.statuses[2]?.id,
      labelIds: [createLabel.id],
      points: 3,
      textVersion: 0,
    });
    expect(edited).toMatchObject({ points: 3, textVersion: 1 });
  });

  test("an issue stored without the field reads 0 and accepts 0", async () => {
    const { update, read, made, mongo } = await setup();
    await update({ title: "Two" });
    await mongo.db.issues.raw.updateOne(
      { _id: new ObjectId(made.id) },
      { $unset: { textVersion: "" } },
    );
    expect((await read()).textVersion).toBe(0);
    expect((await update({ title: "Three", textVersion: 0 })).textVersion).toBe(
      1,
    );
  });

  test("a null or negative version is refused", async () => {
    const { attempt } = await setup();
    for (const textVersion of [null, -1]) {
      expect(await attempt({ title: "x", textVersion })).toBe(
        "validation.errors.invalid-input",
      );
    }
  });
});
