import { describe, expect, test } from "bun:test";
import {
  draftIssues,
  type FieldInput,
  hasSignature,
  publicationIssues,
  shapedField,
} from "./documents.rules";

const input = (changes: Partial<FieldInput> = {}): FieldInput => ({
  id: "a",
  kind: "text",
  page: 0,
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  ...changes,
});

const paths = (fields: FieldInput[], pageCount = 1) =>
  draftIssues(fields.map(shapedField), pageCount).map((issue) => issue.path);

describe("documents rules", () => {
  test("shape a field as stored", () => {
    expect(
      shapedField(input({ label: "  Nom  ", options: ["left out"] })),
    ).toMatchObject({ label: "Nom", required: false, options: [] });
    expect(
      shapedField(input({ kind: "choice", options: [" a ", "b"] })).options,
    ).toEqual(["a", "b"]);
  });

  test("accept a draft whose fields may still miss their texts", () => {
    expect(paths([input(), input({ id: "b", kind: "choice" })])).toEqual([]);
  });

  test("name each problem of a draft", () => {
    expect(paths([input(), input()])).toEqual(["fields.1.id"]);
    expect(paths([input({ id: "a.b" })])).toEqual(["fields.0.id"]);
    expect(paths([input({ page: 1 })])).toEqual(["fields.0.page"]);
    expect(paths([input({ x: 0.5, width: 0.6 })])).toEqual(["fields.0.x"]);
    expect(paths([input({ y: 0.5, height: 0 })])).toEqual(["fields.0.y"]);
    expect(
      paths([input({ kind: "choice", options: ["a", "a", " "] })]),
    ).toEqual(["fields.0.options.1", "fields.0.options.2"]);
  });

  test("ask every published field for a label and every choice for options", () => {
    const fields = [
      input({ label: "Nom" }),
      input({ id: "b", kind: "choice" }),
    ].map(shapedField);
    expect(publicationIssues(fields)).toEqual([
      { path: "fields.1.label", code: "validation.errors.required" },
      { path: "fields.1.options", code: "validation.errors.required" },
    ]);
  });

  test("know whether something is to be signed", () => {
    expect(hasSignature([shapedField(input())])).toBe(false);
    expect(hasSignature([shapedField(input({ kind: "signature" }))])).toBe(
      true,
    );
  });
});
