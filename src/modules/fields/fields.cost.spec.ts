import { describe, expect, test } from "bun:test";
import { computeOperationCost, DEFAULT_MAX_COST } from "@softistx/graxia";
import { buildSchema, parse } from "graphql";

const schema = buildSchema(
  await Bun.file(new URL("../../../schema.graphql", import.meta.url)).text(),
);

describe("the cost of reading the global fields", () => {
  // The form studio and the administration read them whole: over the limit,
  // the API refuses the operation and neither page opens.
  test("every part of a global field fits in one operation", () => {
    const document = parse(`
      query GlobalCustomFields($includeArchived: Boolean) {
        organisation { viewerPermissions }
        globalCustomFields(includeArchived: $includeArchived) {
          id name kind archivedAt
          options { id label colour }
          labels { language label }
          helps { language label }
          projects { id key name }
          forms { id name }
        }
      }
    `);
    const cost = computeOperationCost({ schema, document });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(DEFAULT_MAX_COST);
  });
});
