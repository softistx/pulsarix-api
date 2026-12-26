import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { FormsMongo } from "../../forms/public";
import type { WidgetKeyDocument } from "../models";
import type { KeysCore } from "../services/keys.service";
import { keyFormsLoader } from "./key-forms.data-loader";

describe("keyFormsLoader", () => {
  const [projectId, live, unlinked, archived, draft] = Array.from(
    { length: 5 },
    () => new ObjectId(),
  ) as [ObjectId, ObjectId, ObjectId, ObjectId, ObjectId];
  const form = (id: ObjectId, extra: object = {}) => ({
    id: id.toHexString(),
    publishedVersionId: new ObjectId(),
    archivedAt: null,
    ...extra,
  });
  const keyOf = (id: string, formIds: ObjectId[]) =>
    ({ id, version: 0, projectId, formIds }) as unknown as WidgetKeyDocument;

  test("reads several keys at once, telling what is usable", async () => {
    let reads = 0;
    const mongo = {
      db: {
        forms: {
          findMany: async () => {
            reads += 1;
            return [
              form(live),
              form(unlinked),
              form(archived, { archivedAt: new Date() }),
              form(draft, { publishedVersionId: null }),
            ];
          },
        },
        projectForms: {
          findMany: async () =>
            [live, archived, draft].map((formId) => ({ projectId, formId })),
        },
      },
    } as unknown as FormsMongo;
    const loader = keyFormsLoader(async () => ({
      mongo,
      core: {} as KeysCore,
      organisationId: new ObjectId(),
    }));
    const found = await loader.loadMany([
      keyOf("a", [draft, live, new ObjectId()]),
      keyOf("b", [unlinked, archived]),
      keyOf("c", []),
    ]);
    const shown = (found as { form: { id: string }; usable: boolean }[][]).map(
      (list) => list.map((one) => [one.form.id, one.usable]),
    );
    expect(shown).toEqual([
      [
        [String(draft), false],
        [String(live), true],
      ],
      [
        [String(unlinked), false],
        [String(archived), false],
      ],
      [],
    ]);
    expect(reads).toBe(1);
  });
});
