import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
import { presetDefinition } from "./presets.rules";
import { bound, differs, frozen, thawed } from "./version.rules";

const option = new ObjectId();
const project = {
  id: new ObjectId().toHexString(),
  name: "Version",
  kind: "singleChoice",
  options: [{ id: option, label: "latest", colour: "#000000" }],
} as unknown as CustomFieldDocument;
const fields = new Map([["version", project]]);
const versionOf = (definition: ReturnType<typeof presetDefinition>) =>
  definition.groups
    .flatMap((g) => g.fields)
    .find((field) => field.id === "version");

describe("versions", () => {
  test("binds a new field and moves its option labels to the real ids", () => {
    const draft = bound(presetDefinition("bug", "en"), fields);
    expect(versionOf(draft)).toMatchObject({
      customFieldId: project.id,
      newField: null,
    });
    expect(versionOf(draft)?.optionLabels.map((o) => o.id)).toEqual([
      option.toHexString(),
    ]);
  });

  test("freezes the project field and thaws it again", () => {
    const draft = bound(presetDefinition("bug", "en"), fields);
    const version = frozen(draft, fields);
    expect(versionOf(version)?.customField?.name).toBe("Version");
    expect(thawed(version)).toEqual(draft);
    expect(differs(draft, version)).toBe(false);
    expect(differs({ ...draft, title: [] }, version)).toBe(true);
  });
});
