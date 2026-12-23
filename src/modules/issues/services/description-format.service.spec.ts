import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { intakeKit } from "~/intake";
import { Create, Update, withProject } from "~/issues";
import { accept, send } from "~/public-state";
import { tenancy } from "../../../config/db";

const Read = `query($id: ID!) {
  issues(projectId: $id) { nodes { id description descriptionFormat } }
}`;

interface Written {
  id: string;
  description: string;
  descriptionFormat: string;
}

type Kit = Awaited<ReturnType<typeof intakeKit>>;

// The issue a request is accepted into.
async function accepted(kit: Kit, extra: Record<string, unknown>) {
  await accept(kit, await send(kit, extra));
  const { issues } = await kit.asOwner.call<{ issues: { nodes: Written[] } }>(
    Read,
    { id: kit.project.id },
  );
  return issues.nodes[0] as Written;
}

const edit = async (kit: Kit, id: string, input: Record<string, unknown>) => {
  const vars = { id, input, projectId: kit.project.id };
  await kit.asOwner.call(Update, vars);
  const { issues } = await kit.asOwner.call<{ issues: { nodes: Written[] } }>(
    Read,
    { id: kit.project.id },
  );
  return issues.nodes[0] as Written;
};

describe("how an issue's description is written", () => {
  test("a member's issue is markdown, with its own text or a template's", async () => {
    const { asOwner, project } = await withProject();
    for (const extra of [{ description: "**Mine**" }, { type: "bug" }, {}]) {
      await asOwner.call(Create, {
        input: { projectId: project.id, title: "Made", ...extra },
      });
    }
    const { issues } = await asOwner.call<{ issues: { nodes: Written[] } }>(
      Read,
      { id: project.id },
    );
    expect(issues.nodes.map((issue) => issue.descriptionFormat)).toEqual([
      "markdown",
      "markdown",
      "markdown",
    ]);
  });

  test("a report's text is plain until someone rewrites it", async () => {
    const kit = await intakeKit();
    const made = await accepted(kit, { description: "# not a heading" });
    expect(made.descriptionFormat).toBe("plain");
    const renamed = await edit(kit, made.id, { title: "Renamed" });
    expect(renamed.descriptionFormat).toBe("plain");
    const same = await edit(kit, made.id, {
      description: ` ${made.description} `,
    });
    expect(same.descriptionFormat).toBe("plain");
    const rewritten = await edit(kit, made.id, { description: "**Ours**" });
    expect(rewritten).toMatchObject({
      description: "**Ours**",
      descriptionFormat: "markdown",
    });
  });

  test("a blank report filled by the type's template is markdown", async () => {
    const kit = await intakeKit();
    const made = await accepted(kit, { type: "bug", description: "" });
    expect(made.description).toContain("Steps to reproduce");
    expect(made.descriptionFormat).toBe("markdown");
  });

  test("an issue stored without the format is plain from a report, else markdown", async () => {
    const { asOwner, project, organisation, make } = await withProject();
    const own = await make("Own");
    const reported = await make("Reported");
    const mongo = await tenancy.databaseOf(organisation.id);
    const collection = mongo.db.issues.raw;
    await collection.updateMany({}, { $unset: { descriptionFormat: "" } });
    await collection.updateOne(
      { _id: new ObjectId(reported.id) },
      { $set: { clientReportId: new ObjectId() } },
    );
    const { issues } = await asOwner.call<{ issues: { nodes: Written[] } }>(
      Read,
      { id: project.id },
    );
    const formats = new Map(
      issues.nodes.map((issue) => [issue.id, issue.descriptionFormat]),
    );
    expect(formats.get(own.id)).toBe("markdown");
    expect(formats.get(reported.id)).toBe("plain");
  });
});
