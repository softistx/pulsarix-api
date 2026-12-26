import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../models";
import { codeIssues, withCodes } from "./codes.rules";
import { custom, group, predefined } from "./preset-fields.rules";

const definition = (...fields: FormField[]): FormDefinition => ({
  title: [],
  intro: [],
  thanks: [],
  groups: [group("main", fields)],
});
const en = (label: string) => [{ language: "en" as const, label }];
const codes = (result: FormDefinition) =>
  result.groups[0]?.fields.map((field) => field.code);

describe("withCodes", () => {
  test("derives from the English label, else the kind, and numbers clashes", () => {
    const result = withCodes(
      definition(
        predefined("title"),
        custom("a", en("Été à Paris!")),
        custom("b", en("Été à Paris!")),
        custom("c", [], { kind: "multiChoice" }),
        custom("d", en("Title")),
        custom("e", en("3 steps")),
      ),
      { main: "en" },
    );
    expect(codes(result)).toEqual([
      "title",
      "ete_a_paris",
      "ete_a_paris_2",
      "choice_1",
      "title_2",
      "text_3_steps",
    ]);
  });

  test("keeps the stored code of the same id, and a given one", () => {
    const stored = definition(custom("a", [], { code: "kept" }));
    const result = withCodes(
      definition(
        custom("a", en("Renamed")),
        custom("b", en("B"), { code: "mine" }),
      ),
      { main: "en", stored },
    );
    expect(codes(result)).toEqual(["kept", "mine"]);
  });

  test("codes an option in its question", () => {
    const option = (id: string, label: string) => ({
      id,
      code: "",
      label,
      colour: "#000000",
    });
    const field = custom("a", [], {
      kind: "singleChoice",
      options: [option("x", "Prod"), option("y", "Préprod")],
    });
    const optionCodes = (main: "en" | "fr") =>
      withCodes(definition(field), {
        main,
      }).groups[0]?.fields[0]?.options.map((one) => one.code);
    expect(optionCodes("en")).toEqual(["prod", "preprod"]);
    expect(optionCodes("fr")).toEqual(["option_1", "option_2"]);
  });
});

describe("codeIssues", () => {
  test("refuses a malformed, reserved or repeated code", () => {
    const issues = codeIssues(
      definition(
        predefined("title", { code: "other" }),
        custom("a", [], { code: "email" }),
        custom("b", [], { code: "A b" }),
        custom("c", [], { code: "c" }),
        custom("d", [], { code: "c" }),
      ),
    );
    expect(issues.map((one) => [one.path, one.code])).toEqual([
      ["fields.title.code", "forms.errors.code-reserved"],
      ["fields.a.code", "forms.errors.code-reserved"],
      ["fields.b.code", "validation.errors.invalid"],
      ["fields.d.code", "forms.errors.duplicate"],
    ]);
  });
});
