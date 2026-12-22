import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import {
  type GraphQLNamedType,
  getNamedType,
  isObjectType,
  parse,
} from "graphql";
import { schema } from "@/http/schema";

// Every field of a type, all the way down, as the builder asks for a form.
function selectionOf(type: GraphQLNamedType): string {
  if (!isObjectType(type)) return "";
  const fields = Object.values(type.getFields()).map(
    (field) => `${field.name}${selectionOf(getNamedType(field.type))}`,
  );
  return `{ ${fields.join(" ")} }`;
}

const costOf = (source: string) =>
  computeOperationCost({ schema, document: parse(source) });

describe("what reading forms costs", () => {
  test("a whole form stays under the limit", () => {
    const form = schema.getType("Form");
    if (!form) throw new Error("no Form type");
    const whole = selectionOf(form);
    expect(whole).toContain("optionLabels{ id labels{ language label } }");

    expect(
      costOf(`{ form(id: "f", projectId: "p") ${whole} }`),
    ).toBeLessThanOrEqual(5000);
  });

  test("the list of a project's forms does too", () => {
    expect(
      costOf(`{ project(key: "p") {
        forms { id name preset publishedAt unpublishedChanges }
      } }`),
    ).toBeLessThanOrEqual(5000);
  });
});
