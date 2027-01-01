import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "./fields.model";
import { ownField, shownOptions, usedField } from "./fields.utils";

const id = new ObjectId();
const projectId = new ObjectId();
const field = Object.defineProperty(
  { _id: id, name: "Team", types: [], order: 0, projectId: null },
  "id",
  { value: id.toHexString() },
) as unknown as CustomFieldDocument;

describe("a project's view of a field", () => {
  test("its own field keeps its id", () => {
    expect(ownField(field, projectId)).toMatchObject({
      id: id.toHexString(),
      projectId,
      global: false,
    });
  });

  test("a global one takes the use's types and order", () => {
    expect(
      usedField(field, { projectId, types: ["bug"], order: 3 }),
    ).toMatchObject({
      id: id.toHexString(),
      projectId,
      types: ["bug"],
      order: 3,
      global: true,
    });
  });

  test("shows option ids as text", () => {
    const option = { id: new ObjectId(), label: "Red", colour: "#ff0000" };
    expect(shownOptions([option])).toEqual([
      { ...option, id: option.id.toHexString() },
    ]);
  });
});
