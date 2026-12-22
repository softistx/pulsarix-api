import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
import type { FormField } from "../models";
import { planCustom } from "./custom.rules";
import { custom, group } from "./preset-fields.rules";

const label = (text: string) => [{ language: "en" as const, label: text }];
const existing = (name: string, more: object = {}) =>
  ({
    id: new ObjectId().toHexString(),
    name,
    nameKey: name.toLowerCase(),
    kind: "text",
    options: [],
    archivedAt: null,
    ...more,
  }) as unknown as CustomFieldDocument;

const plan = (fields: FormField[], project: CustomFieldDocument[]) =>
  planCustom(
    { title: [], intro: [], thanks: [], groups: [group("main", fields)] },
    "en",
    project,
  );
const codes = (fields: FormField[], project: CustomFieldDocument[]) =>
  plan(fields, project).issues.map((i) => i.code);

describe("planCustom", () => {
  test("creates the missing fields and reuses those of the same kind", () => {
    const steps = existing("Steps");
    const { found, create, issues } = plan(
      [custom("a", label("steps")), custom("b", label("Browser"))],
      [steps],
    );
    expect(issues).toEqual([]);
    expect(found.get("a")).toBe(steps);
    expect(create.map((c) => [c.formFieldId, c.name])).toEqual([
      ["b", "Browser"],
    ]);
  });

  test("refuses a named field that is gone, archived or a person", () => {
    const old = existing("Old", { archivedAt: new Date() });
    const who = existing("Who", { kind: "person" });
    const named = (id: string, customFieldId: string) => ({
      ...custom(id, label(id)),
      newField: null,
      customFieldId,
    });
    expect(
      codes(
        [
          named("a", old.id),
          named("b", who.id),
          named("c", new ObjectId().toHexString()),
        ],
        [old, who],
      ),
    ).toEqual([
      "fields.errors.archived",
      "validation.errors.invalid",
      "fields.errors.not-found",
    ]);
  });

  test("refuses a name taken by another kind, or given twice", () => {
    expect(
      codes(
        [custom("a", label("Count"))],
        [existing("Count", { kind: "number" })],
      ),
    ).toEqual(["fields.errors.name-taken"]);
    expect(
      codes([custom("a", label("x")), custom("b", label("X"))], []),
    ).toEqual(["forms.errors.duplicate"]);
  });

  test("holds the project's cap of active fields", () => {
    const full = Array.from({ length: 50 }, (_, i) => existing(`f${i}`));
    expect(codes([custom("a", label("new"))], full)).toEqual([
      "fields.errors.too-many",
    ]);
  });
});
