import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import {
  DISCARD_FORM_DRAFT_MUTATION,
  definitionInput,
  en,
  type Form,
  withForms,
} from "~/forms";
import { codeOf } from "~/http";

const kit = authApp();

// The minimal definition with a heading above its question and a callout below.
const withBlocks = () => {
  const definition = definitionInput();
  const [group] = definition.groups;
  const blocks = [
    { id: "head", kind: "heading", texts: en("Your request") },
    { id: "note", kind: "callout", texts: en("**Read** this") },
  ];
  return {
    ...definition,
    groups: [{ ...group, blocks, order: ["head", "title", "note"] }],
  };
};

describe("the blocks of a form", () => {
  test("are saved, published and kept for an older client", async () => {
    const { create, save, publish, read } = await withForms(kit);
    const form = await create("One");
    const saved = (await save(form, withBlocks())).data?.saveFormDraft as Form;
    expect(saved.draft.groups[0]?.order).toEqual(["head", "title", "note"]);
    expect(saved.draft.groups[0]?.blocks.map((b) => b.tone)).toEqual([
      null,
      "info",
    ]);
    expect(saved.translations.map((t) => t.path)).toContain(
      "groups[#main].blocks[#head].texts",
    );
    const published = (await publish(saved)).data?.publishForm as Form;
    expect(published.published?.definition.groups[0]?.blocks).toEqual(
      saved.draft.groups[0]?.blocks ?? [],
    );
    // An older client sends neither `blocks` nor `order`.
    await save(published, definitionInput());
    const kept = (await read(form.id)).draft.groups[0];
    expect(kept?.order).toEqual(["head", "title", "note"]);
    expect(kept?.blocks).toEqual(saved.draft.groups[0]?.blocks ?? []);
  });

  test("need their text to publish, and discard brings them back", async () => {
    const { create, save, publish, asOwner } = await withForms(kit);
    const form = await create("Two");
    const saved = (await save(form, withBlocks())).data?.saveFormDraft as Form;
    const published = (await publish(saved)).data?.publishForm as Form;
    const definition = definitionInput();
    const [group] = definition.groups;
    const emptied = (
      await save(published, {
        ...definition,
        groups: [{ ...group, blocks: [] }],
      })
    ).data?.saveFormDraft as Form;
    expect(emptied.draft.groups[0]?.blocks).toEqual([]);
    const { discardFormDraft } = await asOwner.call<{
      discardFormDraft: Form;
    }>(DISCARD_FORM_DRAFT_MUTATION, { id: form.id });
    expect(discardFormDraft.draft).toEqual(published.draft);
    const textless = {
      ...definition,
      groups: [{ ...group, blocks: [{ id: "empty", kind: "text" }] }],
    };
    const next = (await save(discardFormDraft, textless)).data
      ?.saveFormDraft as Form;
    expect(codeOf(await publish(next))).toBeDefined();
  });
});
