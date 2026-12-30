import { describe, expect, test } from "bun:test";
import { mcpExclusions } from "./mcp.policy";

const sdl = await Bun.file(
  new URL("../core/platform/platform.graphqls", import.meta.url),
).text();

// The fields of an `extend type` block: a name at the block's indentation.
const fieldsOf = (root: string) =>
  [
    ...(sdl.split(`extend type ${root} {`)[1]?.split("\n}")[0] ?? "").matchAll(
      /^ {2}([a-zA-Z]+)[(:]/gm,
    ),
  ].map((match) => `${root}.${match[1]}`);

describe("the operators' console over MCP", () => {
  test("no operation and no type of it is a tool", () => {
    const operations = [...fieldsOf("Query"), ...fieldsOf("Mutation")];
    expect(operations).toHaveLength(14);
    for (const name of operations) expect(mcpExclusions).toContain(name);
    const types = [...sdl.matchAll(/^type (\w+)/gm)].map((match) => match[1]);
    for (const type of types) expect(mcpExclusions).toContain(`${type}.*`);
  });
});

describe("time over MCP", () => {
  test("every time operation is a tool", () => {
    for (const name of [
      "Query.myTimer",
      "Query.timeEntries",
      "Query.timeSummary",
      "Query.myWeek",
      "Query.timeCsv",
      "Mutation.logTime",
      "Mutation.updateTimeEntry",
      "Mutation.deleteTimeEntry",
      "Mutation.moveIssueTime",
      "Mutation.startTimer",
      "Mutation.stopTimer",
      "Mutation.discardTimer",
    ]) {
      expect(mcpExclusions).not.toContain(name);
    }
  });
});

describe("billing over MCP", () => {
  test("no billing operation nor type is a tool", async () => {
    const sdl = await Promise.all(
      ["settings", "billings"].map((name) =>
        Bun.file(
          new URL(
            `../modules/billing/graphql/${name}.graphqls`,
            import.meta.url,
          ),
        ).text(),
      ),
    );
    const names = [...sdl.join("\n").matchAll(/^type (\w+)/gm)].map(
      (match) => `${match[1]}.*`,
    );
    expect(names).toHaveLength(10);
    for (const name of [
      ...names,
      "Query.billingSettings",
      "Query.projectBillingSettings",
      "Mutation.updateBillingSettings",
      "Mutation.updateProjectBillingSettings",
      "Query.billingCustomers",
      "Query.billingPreview",
      "Query.billings",
      "Query.billing",
      "Mutation.markAsInvoiced",
      "Mutation.releaseBilling",
    ]) {
      expect(mcpExclusions).toContain(name);
    }
  });
});
