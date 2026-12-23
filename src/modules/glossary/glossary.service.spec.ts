import { describe, expect, test } from "bun:test";
import { authApp, memberWith, ownerWithOrganisation } from "~/auth";
import {
  ALWAYS_TRANSLATE_MUTATION,
  CREATE_TERM_MUTATION,
  correction,
  DELETE_TERM_MUTATION,
  TERMS_QUERY,
  type Term,
  UPDATE_TERM_MUTATION,
} from "~/glossary";
import { codeOf } from "~/http";
import { tenancy } from "../../config/db";
import type { GlossaryMongo } from "./glossary.mongo";
import { MAX_TERMS } from "./glossary.rules";

const kit = authApp();

async function setup() {
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const asOwner = kit.client(owner.token, { organisation: organisation.id });
  const add = async (term: string, more: object = {}) =>
    (
      await asOwner.call<{ createGlossaryTerm: Term }>(CREATE_TERM_MUTATION, {
        input: { term, sourceLanguage: "en", keepAsIs: true, ...more },
      })
    ).createGlossaryTerm;
  const refused = async (query: string, variables: Record<string, unknown>) =>
    codeOf(await asOwner.attempt(query, variables));
  const list = async (client = asOwner) =>
    (await client.call<{ glossaryTerms: Term[] }>(TERMS_QUERY)).glossaryTerms;
  const correct = async (term: string, label: string) =>
    (
      await asOwner.call<{ alwaysTranslate: Term }>(ALWAYS_TRANSLATE_MUTATION, {
        input: correction(term, label),
      })
    ).alwaysTranslate;
  return { owner, organisation, asOwner, add, refused, list, correct };
}

const french = (label: string | null) => [{ language: "fr", label }];
const input = (term: string) => ({
  input: { term, sourceLanguage: "en", keepAsIs: true },
});

describe("the translation glossary", () => {
  test("a member reads it, only an administrator writes it", async () => {
    const { owner, organisation, add, list } = await setup();
    const term = await add("Acme");
    const member = await memberWith(
      kit,
      organisation.id,
      owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: organisation.id,
    });
    expect(await list(asMember)).toEqual([term]);
    for (const [query, variables] of [
      [CREATE_TERM_MUTATION, input("Other")],
      [UPDATE_TERM_MUTATION, { id: term.id, input: { term: "Other" } }],
      [DELETE_TERM_MUTATION, { id: term.id }],
      [ALWAYS_TRANSLATE_MUTATION, { input: correction("Acme", "Acmé") }],
    ] as const) {
      expect(codeOf(await asMember.attempt(query, variables))).toBe(
        "auth.errors.forbidden",
      );
    }
  });

  test("another organisation sees and changes nothing of it", async () => {
    const first = await setup();
    const term = await first.add("Acme");
    const other = await setup();
    expect(await other.list()).toEqual([]);
    expect(await other.refused(DELETE_TERM_MUTATION, { id: term.id })).toBe(
      "glossary.errors.not-found",
    );
  });

  test("one term whatever its case, accents and spaces", async () => {
    const { add, refused, list } = await setup();
    await add("  Élan   Vital ");
    expect((await list())[0]?.term).toBe("Élan Vital");
    expect(await refused(CREATE_TERM_MUTATION, input("elan vital"))).toBe(
      "glossary.errors.duplicate",
    );
    const other = await add("Other");
    expect(
      await refused(UPDATE_TERM_MUTATION, {
        id: other.id,
        input: { term: "ELAN VITAL" },
      }),
    ).toBe("glossary.errors.duplicate");
  });

  test("two writers of the same term make one row", async () => {
    const { asOwner, list } = await setup();
    const answers = await Promise.all(
      ["Acme", "ACME"].map((term) =>
        asOwner.attempt(CREATE_TERM_MUTATION, input(term)),
      ),
    );
    expect(answers.map(codeOf).sort()).toEqual([
      "glossary.errors.duplicate",
      undefined,
    ]);
    expect(await list()).toHaveLength(1);
  });

  test("holds no more than the limit, concurrent writers included", async () => {
    const { organisation, asOwner, list } = await setup();
    const { db } = (await tenancy.databaseOf(
      organisation.id,
    )) as unknown as GlossaryMongo;
    for (let i = 0; i < MAX_TERMS - 1; i++) {
      await db.glossaryTerms.create({
        term: `term ${i}`,
        termKey: `term ${i}`,
        sourceLanguage: "en",
        keepAsIs: true,
        translations: [],
      });
    }
    const answers = await Promise.all(
      ["one", "two"].map((term) =>
        asOwner.attempt(CREATE_TERM_MUTATION, input(term)),
      ),
    );
    expect(answers.map(codeOf).sort()).toEqual([
      "glossary.errors.too-many",
      undefined,
    ]);
    // The whole glossary stays under the query cost limit.
    expect(await list()).toHaveLength(MAX_TERMS);
  });

  test("a term is kept as is or translated", async () => {
    const { asOwner, add, refused } = await setup();
    const none = { term: "x", sourceLanguage: "en" };
    for (const wrong of [
      none,
      { ...none, keepAsIs: true, translations: french("y") },
      { ...none, translations: [{ language: "en", label: "y" }] },
      { ...none, translations: [{ language: "xx", label: "y" }] },
      { ...none, translations: [...french("y"), ...french("z")] },
    ]) {
      expect(await refused(CREATE_TERM_MUTATION, { input: wrong })).toBe(
        "validation.errors.invalid-input",
      );
    }
    const term = await add("Ticket", {
      keepAsIs: false,
      translations: french("Billet"),
    });
    const { updateGlossaryTerm: kept } = await asOwner.call<{
      updateGlossaryTerm: Term;
    }>(UPDATE_TERM_MUTATION, {
      id: term.id,
      input: { keepAsIs: true, version: term.version },
    });
    expect(kept).toMatchObject({ keepAsIs: true, translations: [] });
    expect(
      await refused(UPDATE_TERM_MUTATION, {
        id: term.id,
        input: { term: "Tickets", version: term.version },
      }),
    ).toBe("glossary.errors.stale-version");
  });

  test("deletes a term", async () => {
    const { asOwner, add, list } = await setup();
    const { id } = await add("Acme");
    await asOwner.call(DELETE_TERM_MUTATION, { id });
    expect(await list()).toEqual([]);
  });

  test("always translate creates, then replaces, then repeats", async () => {
    const { correct, list } = await setup();
    const created = await correct("Ticket", "Billet");
    expect(created).toMatchObject({
      keepAsIs: false,
      translations: french("Billet"),
    });
    const replaced = await correct("ticket", "Demande");
    expect(replaced).toMatchObject({
      id: created.id,
      term: "Ticket",
      translations: french("Demande"),
    });
    expect(await correct("Ticket", "Demande")).toEqual(replaced);
    expect(await list()).toEqual([replaced]);
  });

  test("always translate turns a kept term into a translated one", async () => {
    const { add, correct } = await setup();
    const kept = await add("Acme");
    expect(await correct("acme", "Acmé")).toMatchObject({
      id: kept.id,
      keepAsIs: false,
      translations: french("Acmé"),
    });
  });

  test("the same word in another source language is another term", async () => {
    const { add, list } = await setup();
    const english = await add("Pain");
    const french = await add("pain", { sourceLanguage: "fr" });
    expect(french.id).not.toBe(english.id);
    expect(await list()).toHaveLength(2);
  });
});
