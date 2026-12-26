import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField, FormGroup } from "../models";
import { custom, group, predefined } from "./preset-fields.rules";
import { structureIssues } from "./structure.rules";
import { onlyTypes } from "./type-limit.rules";

const definition = (...groups: FormGroup[]): FormDefinition => ({
  title: [],
  intro: [],
  thanks: [],
  groups,
});
const found = (...fields: FormField[]) =>
  structureIssues(definition(group("main", fields))).map((i) => [
    i.path,
    i.code,
  ]);
const title = predefined("title");

describe("structureIssues", () => {
  test("accepts an incomplete draft with its title", () => {
    expect(found({ ...title, labels: [] })).toEqual([]);
  });

  test("the title is there once, shown, required and never limited", () => {
    expect(found()).toEqual([["groups", "forms.errors.title-field"]]);
    expect(
      found({
        ...title,
        hidden: true,
        required: false,
        condition: onlyTypes(["bug"]),
      }),
    ).toEqual([
      ["fields.title.condition", "forms.errors.not-limitable"],
      ["fields.title.hidden", "validation.errors.invalid"],
      ["fields.title.required", "validation.errors.required"],
      ["fields.title.hostKey", "forms.errors.host-key-required"],
    ]);
    expect(found(title, { ...title, id: "other" })).toEqual([
      ["fields.other.source", "forms.errors.duplicate"],
    ]);
  });

  test("ids and keys are given once", () => {
    const one = custom("a", [], { code: "a", hostKey: "k" });
    expect(found(title, one, { ...one })).toEqual([
      ["fields.a.id", "forms.errors.duplicate"],
      ["fields.a.hostKey", "forms.errors.duplicate"],
      ["fields.a.code", "forms.errors.duplicate"],
    ]);
  });

  test("choices are the API's, a question never asks a person", () => {
    const type = predefined("type", {
      choices: [{ id: "other", labels: [] }],
    });
    const person = custom("who", [], { kind: "person", code: "who" });
    expect(found(title, type, person)).toEqual([
      ["fields.type.choices", "validation.errors.invalid"],
      ["fields.who.kind", "validation.errors.invalid"],
    ]);
  });

  test("caps the groups and fields", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      custom(`f${i}`, [], { code: `f${i}` }),
    );
    expect(found(title, ...many)).toEqual([
      ["fields", "validation.errors.out-of-range"],
    ]);
    const groups = Array.from({ length: 9 }, (_, i) =>
      group(`g${i}`, i === 0 ? [title] : []),
    );
    expect(structureIssues(definition(...groups)).map((i) => i.path)).toEqual([
      "groups",
    ]);
  });
});
