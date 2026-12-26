import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import {
  type GraphQLNamedType,
  getNamedType,
  isObjectType,
  parse,
} from "graphql";
import { schema } from "@/http/schema";

// Every field of a type, all the way down, as the builder asks for a form. A
// project and a link's form lead back to forms: their names are what is read.
function selectionOf(type: GraphQLNamedType, above: string[] = []): string {
  if (!isObjectType(type)) return "";
  if (type.name === "Project") return "{ id key name }";
  if (above.includes(type.name)) return "{ id name }";
  const path = [...above, type.name];
  const fields = Object.values(type.getFields()).map(
    (field) => `${field.name}${selectionOf(getNamedType(field.type), path)}`,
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

    expect(costOf(`{ form(id: "f") ${whole} }`)).toBeLessThanOrEqual(5000);
  });

  test("the organisation's list, with each form's projects, does too", () => {
    expect(
      costOf(`{ forms(includeArchived: true) {
        id name processing archivedAt links {
          projectId project { name key } tab { name order }
          mappings { questionId customFieldId broken }
        }
      } }`),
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
