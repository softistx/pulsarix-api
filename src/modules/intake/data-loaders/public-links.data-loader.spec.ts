import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { KeysCore } from "../services/keys.service";
import { publicLinksLoader } from "./public-links.data-loader";

describe("publicLinksLoader", () => {
  const [project, form, other] = [
    new ObjectId(),
    new ObjectId(),
    new ObjectId(),
  ];

  test("reads the live links of several project forms at once", async () => {
    const filters: unknown[] = [];
    const organisationId = new ObjectId();
    const createdAt = new Date();
    const core = {
      db: {
        widgetKeys: {
          findMany: async ({ filter }: { filter: unknown }) => {
            filters.push(filter);
            const link = { publicKey: "fl_live_x", active: true, createdAt };
            return [{ ...link, projectId: project, formIds: [form] }];
          },
        },
      },
    } as unknown as KeysCore;
    const loader = publicLinksLoader(async () => ({ core, organisationId }));
    const found = await loader.loadMany([
      `${project}:${form}`,
      `${project}:${other}`,
    ]);
    expect(found).toMatchObject([{ key: "fl_live_x", active: true }, null]);
    expect(filters).toEqual([
      {
        organisationId,
        kind: "link",
        projectId: { $in: [project, project] },
        formIds: { $in: [form, other] },
        revokedAt: null,
      },
    ]);
  });

  test("answers null to a viewer who may not manage the project", async () => {
    const loader = publicLinksLoader(async () => null);
    expect(await loader.load(`${project}:${form}`)).toBeNull();
  });
});
