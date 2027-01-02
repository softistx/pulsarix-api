import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { ObjectId } from "mongodb";
import { memberWith } from "~/auth";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { tenancy } from "../../../config/db";

const ALL = `{
  organisationWidgetKeys { id label active publicKey project { key name } }
}`;
const CREATE = `mutation($input: CreateWidgetKeyInput!) {
  createWidgetKey(input: $input) { id }
}`;
const REVOKE = `mutation($id: ID!, $projectId: ID!) {
  revokeWidgetKey(id: $id, projectId: $projectId)
}`;

interface Listed {
  id: string;
  label: string;
  project: { key: string; name: string };
}

type Kit = Awaited<ReturnType<typeof intakeKit>>;

const listed = async (kit: Kit) =>
  (await kit.asOwner.call<{ organisationWidgetKeys: Listed[] }>(ALL))
    .organisationWidgetKeys;

// A second project with a key of its own.
async function secondKey(kit: Kit) {
  const { createProject } = await kit.asOwner.call<{
    createProject: { id: string };
  }>(`mutation { createProject(input: { key: "OTH", name: "Other" }) { id } }`);
  const { createWidgetKey } = await kit.asOwner.call<{
    createWidgetKey: { id: string };
  }>(CREATE, {
    input: {
      projectId: createProject.id,
      label: "Shop",
      allowedOrigins: [kit.site],
    },
  });
  return { project: createProject.id, key: createWidgetKey.id };
}

describe("the widget keys of an organisation", () => {
  test("every project's, each with its project, without revoked ones or public links", async () => {
    const kit = await intakeKit();
    const other = await secondKey(kit);
    expect(await listed(kit)).toMatchObject([
      { id: kit.key.id, label: "Site", project: { key: "ABC", name: "Alpha" } },
      { id: other.key, label: "Shop", project: { key: "OTH", name: "Other" } },
    ]);
    await kit.asOwner.call(REVOKE, { id: other.key, projectId: other.project });
    expect((await listed(kit)).map((key) => key.id)).toEqual([kit.key.id]);
  });

  test("never another organisation's, nor a hidden project's", async () => {
    const kit = await intakeKit();
    const other = await secondKey(kit);
    const stranger = await intakeKit();
    expect((await listed(stranger)).map((key) => key.id)).toEqual([
      stranger.key.id,
    ]);
    // No write makes a project hidden yet.
    const db = dbOf(await tenancy.databaseOf(kit.organisation.id));
    await db
      .collection("projects")
      .updateOne(
        { _id: new ObjectId(other.project) },
        { $set: { visibility: "private" } },
        { bypassDocumentValidation: true },
      );
    expect((await listed(kit)).map((key) => key.id)).toEqual([kit.key.id]);
  });

  test("needs `intake:manage`", async () => {
    const kit = await intakeKit();
    const { token } = await memberWith(
      kit.kit,
      kit.organisation.id,
      kit.owner.token,
      "member",
    );
    const member = kit.kit.client(token, { organisation: kit.organisation.id });
    expect(codeOf(await member.attempt(ALL))).toBe("auth.errors.forbidden");
  });
});
