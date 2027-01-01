import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { CustomFieldDocument } from "../../fields/public";
import { formDefinition } from "../models";
import {
  globalFieldOf,
  isFieldText,
  linkedAs,
  linkedMappings,
  linkIssues,
  materialised,
  refreshedLinks,
} from "./linked.rules";

const en = (label: string) => ({ language: "en" as const, label });
const fr = (label: string) => ({ language: "fr" as const, label });

const red = new ObjectId();
const source = (more: Partial<CustomFieldDocument> = {}) =>
  ({
    id: "f1",
    name: "Team",
    kind: "singleChoice",
    options: [{ id: red, label: "Red", colour: "#ff0000" }],
    labels: [fr("Équipe")],
    helps: [fr("Choisir")],
    archivedAt: null,
    ...more,
  }) as unknown as CustomFieldDocument;

const definitionOf = (...fields: object[]) =>
  formDefinition.parse({
    title: [],
    intro: [],
    thanks: [],
    groups: [{ id: "main", title: [], help: [], fields }],
  });

const linked = {
  id: "team",
  code: "team",
  source: "custom",
  customFieldId: "f1",
};

const sources = new Map([["f1", source()]]);

describe("a linked question's copy", () => {
  test("takes the kind, texts and options, the name in the main language", () => {
    const [field] = definitionOf(linked).groups[0]?.fields ?? [];
    const copy = materialised(field as never, source(), "en");
    expect(copy).toMatchObject({
      kind: "singleChoice",
      labels: [fr("Équipe"), en("Team")],
      helps: [fr("Choisir")],
      options: [{ id: red.toHexString(), label: "Red", colour: "#ff0000" }],
    });
  });

  test("keeps an option's code, and leaves the other questions alone", () => {
    const stored = definitionOf({
      ...linked,
      options: [
        {
          id: red.toHexString(),
          code: "kept",
          label: "Old",
          colour: "#000000",
        },
      ],
    });
    const other = { id: "own", code: "own", source: "custom", kind: "text" };
    const definition = definitionOf(...(stored.groups[0]?.fields ?? []), other);
    const [first, second] =
      refreshedLinks(definition, sources, "en").groups[0]?.fields ?? [];
    expect(first?.options).toMatchObject([{ code: "kept", label: "Red" }]);
    expect(second).toEqual(definition.groups[0]?.fields[1]);
  });
});

describe("what a link refuses", () => {
  const codes = (
    definition: ReturnType<typeof definitionOf>,
    found = sources,
    stored = definitionOf(),
  ) => linkIssues(definition, found, stored).map((one) => one.code);

  test("an unknown field, a person one, and a question not custom", () => {
    expect(codes(definitionOf(linked))).toEqual([]);
    expect(codes(definitionOf(linked), new Map())).toEqual([
      "forms.errors.linked-not-found",
    ]);
    const person = new Map([["f1", source({ kind: "person" })]]);
    expect(codes(definitionOf(linked), person)).toEqual([
      "forms.errors.linked-person",
    ]);
    const title = { id: "title", source: "title", customFieldId: "f1" };
    expect(codes(definitionOf(title))).toEqual(["validation.errors.invalid"]);
  });

  test("an archived field, unless the draft already holds the link", () => {
    const archived = new Map([["f1", source({ archivedAt: new Date() })]]);
    expect(codes(definitionOf(linked), archived)).toEqual([
      "forms.errors.linked-archived",
    ]);
    expect(codes(definitionOf(linked), archived, definitionOf(linked))).toEqual(
      [],
    );
  });
});

describe("the mappings a link stands for", () => {
  const fieldId = new ObjectId().toHexString();
  const optionId = new ObjectId().toHexString();
  const definition = definitionOf({
    ...linked,
    customFieldId: fieldId,
    options: [{ id: optionId, label: "Red", colour: "#ff0000" }],
  });

  test("maps the question and its options to the field's", () => {
    const [mapping] = linkedMappings(definition, []);
    expect(mapping?.questionId).toBe("team");
    expect(mapping?.customFieldId.toHexString()).toBe(fieldId);
    expect(mapping?.options[0]?.fieldOptionId.toHexString()).toBe(optionId);
  });

  test("gives way to a mapping by hand, of the question or the field", () => {
    const byHand = (questionId: string, target: ObjectId) => [
      { questionId, customFieldId: target, options: [] },
    ];
    expect(linkedMappings(definition, byHand("team", new ObjectId()))).toEqual(
      [],
    );
    expect(
      linkedMappings(definition, byHand("other", new ObjectId(fieldId))),
    ).toEqual([]);
  });
});

describe("a question made into a field", () => {
  test("gives its texts in the shipped languages", () => {
    const definition = definitionOf({
      id: "team",
      source: "custom",
      kind: "singleChoice",
      labels: [en("Team"), { language: "xx", label: "?" }],
      options: [{ id: "red", label: "Red", colour: "#ff0000" }],
    });
    const [field] = definition.groups[0]?.fields ?? [];
    expect(globalFieldOf(field as never, "Squad")).toEqual({
      name: "Squad",
      kind: "singleChoice",
      options: [{ label: "Red", colour: "#ff0000" }],
      labels: [en("Team")],
      helps: [],
    });
  });

  test("takes the field's option ids, keeping their codes", () => {
    const definition = definitionOf({
      id: "team",
      code: "team",
      source: "custom",
      kind: "singleChoice",
      options: [{ id: "red", code: "r", label: "Red", colour: "#ff0000" }],
      optionLabels: [{ id: "red", labels: [fr("Rouge")] }],
    });
    const [field] =
      linkedAs(definition, "team", source(), "en").groups[0]?.fields ?? [];
    expect(field).toMatchObject({
      customFieldId: "f1",
      options: [{ id: red.toHexString(), code: "r" }],
      optionLabels: [{ id: red.toHexString() }],
    });
  });

  test("its label and help are the field's texts, nothing else is", () => {
    const definition = definitionOf(linked);
    const at = "groups[#main].fields[#team]";
    expect(isFieldText(definition, `${at}.labels`)).toBe(true);
    expect(isFieldText(definition, `${at}.helps`)).toBe(true);
    expect(isFieldText(definition, "title")).toBe(false);
  });
});
