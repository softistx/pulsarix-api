import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { intakeKit } from "~/intake";
import { coreMongo } from "../../../config/db";

const WRONG = "intake.errors.wrong-project";

const Update = `mutation($id: ID!, $input: UpdateWidgetKeyInput!, $projectId: ID!) {
  updateWidgetKey(id: $id, input: $input, projectId: $projectId) { id label }
}`;
const Rotate = `mutation($id: ID!, $projectId: ID!) {
  rotateWidgetKey(id: $id, projectId: $projectId) { id publicKey }
}`;
const Revoke = `mutation($id: ID!, $projectId: ID!) {
  revokeWidgetKey(id: $id, projectId: $projectId)
}`;
const Generate = `mutation($keyId: ID!, $projectId: ID!) {
  generateWidgetIdentitySecret(keyId: $keyId, projectId: $projectId) { secret }
}`;

async function withOtherProject() {
  const kit = await intakeKit();
  const { createProject: other } = await kit.asOwner.call<{
    createProject: { id: string };
  }>(`mutation { createProject(input: { key: "OTH", name: "Other" }) { id } }`);
  const stored = () =>
    coreMongo.db.widgetKeys.findFirst({ publicKey: kit.key.publicKey });
  return { kit, other: other.id, own: kit.project.id, stored };
}

describe("the project of the widget key writes", () => {
  test("updateWidgetKey refuses another project and changes nothing", async () => {
    const { kit, other, own, stored } = await withOtherProject();
    const vars = { id: kit.key.id, input: { label: "Renamed" } };
    const refused = await kit.asOwner.attempt(Update, {
      ...vars,
      projectId: other,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await stored())?.label).toBe("Site");
    const done = await kit.asOwner.call<{ updateWidgetKey: { label: string } }>(
      Update,
      { ...vars, projectId: own },
    );
    expect(done.updateWidgetKey.label).toBe("Renamed");
  });

  test("rotateWidgetKey refuses another project and keeps the key value", async () => {
    const { kit, other, own, stored } = await withOtherProject();
    const refused = await kit.asOwner.attempt(Rotate, {
      id: kit.key.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await stored())?.publicKey).toBe(kit.key.publicKey);
    const done = await kit.asOwner.call<{
      rotateWidgetKey: { publicKey: string };
    }>(Rotate, { id: kit.key.id, projectId: own });
    expect(done.rotateWidgetKey.publicKey).not.toBe(kit.key.publicKey);
  });

  test("generateWidgetIdentitySecret refuses another project and stores no secret", async () => {
    const { kit, other, own, stored } = await withOtherProject();
    const refused = await kit.asOwner.attempt(Generate, {
      keyId: kit.key.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await stored())?.identitySecret ?? null).toBeNull();
    const done = await kit.asOwner.call<{
      generateWidgetIdentitySecret: { secret: string };
    }>(Generate, { keyId: kit.key.id, projectId: own });
    expect(done.generateWidgetIdentitySecret.secret.length).toBeGreaterThan(40);
    expect((await stored())?.identitySecret).toBeString();
  });

  test("revokeWidgetKey refuses another project and keeps the key live", async () => {
    const { kit, other, own, stored } = await withOtherProject();
    const refused = await kit.asOwner.attempt(Revoke, {
      id: kit.key.id,
      projectId: other,
    });
    expect(codeOf(refused)).toBe(WRONG);
    expect((await stored())?.revokedAt).toBeNull();
    await kit.asOwner.call(Revoke, { id: kit.key.id, projectId: own });
    expect((await stored())?.revokedAt).toBeInstanceOf(Date);
  });

  test("an unknown or revoked key is 404 whatever projectId is named", async () => {
    const { kit, other } = await withOtherProject();
    const refused = await kit.asOwner.attempt(Revoke, {
      id: "0".repeat(24),
      projectId: other,
    });
    expect(codeOf(refused)).toBe("intake.errors.key-not-found");
    await kit.asOwner.call(Revoke, {
      projectId: kit.project.id,
      id: kit.key.id,
    });
    for (const projectId of [other, kit.project.id]) {
      const again = await kit.asOwner.attempt(Update, {
        id: kit.key.id,
        input: { label: "x" },
        projectId,
      });
      expect(codeOf(again)).toBe("intake.errors.key-not-found");
    }
  });
});
