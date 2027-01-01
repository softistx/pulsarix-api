import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { TestS3 } from "@softistx/s3/testing";
import { PDFDocument } from "pdf-lib";
import { authApp, memberWith, ownerWithOrganisation } from "~/auth";
import { codeOf } from "~/http";
import { bucketKeys, call, startMediaS3 } from "~/media";
import {
  ARCHIVE_FORM_MUTATION,
  CREATE_FORM_MUTATION,
  definitionInput,
  en,
  type Form,
  PUBLISH_FORM_MUTATION,
  SAVE_FORM_DRAFT_MUTATION,
} from "../../../../test/forms";

// A template generated from a form, through the real app and a real S3 API.
let s3: TestS3;
let kit: ReturnType<typeof authApp>;
let world: Awaited<ReturnType<typeof setup>>;

async function setup() {
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const member = await memberWith(kit, organisation.id, owner.token, "member");
  const other = await ownerWithOrganisation(kit, "South Star");
  const as = kit.client(owner.token, { organisation: organisation.id });
  return { owner, organisation, member, other, as };
}

beforeAll(async () => {
  const started = await startMediaS3();
  s3 = started.s3;
  kit = authApp({ media: started.media });
  world = await setup();
}, 300_000);
afterAll(() => s3.stop(), 60_000);

const stored = () =>
  bucketKeys(s3, `organisations/${world.organisation.id}/documents/`);

const Generate = `mutation($input: CreateDocumentTemplateFromFormInput!) {
  createDocumentTemplateFromForm(input: $input) {
    template { id name sourceKey pageCount version
      fields { id kind label required options page x y width height } }
    skipped { questionId label reason }
    conditional { questionId label }
    conditionalBlocks { blockId text }
  } }`;
const Publish = `mutation($id: ID!) {
  publishDocumentTemplate(id: $id) { published { fillableKey } } }`;

interface Generated {
  createDocumentTemplateFromForm: {
    template: {
      id: string;
      name: string;
      sourceKey: string;
      pageCount: number;
      version: number;
      fields: {
        id: string;
        kind: string;
        required: boolean;
        x: number;
        y: number;
      }[];
    };
    skipped: { questionId: string; reason: string }[];
    conditional: { questionId: string }[];
    conditionalBlocks: { blockId: string; text: string }[];
  };
}

const generate = (input: object, as = world.as) =>
  as.attempt<Generated>(Generate, { input });

async function draft(name: string, ...fields: object[]) {
  const { createForm } = await world.as.call<{ createForm: Form }>(
    CREATE_FORM_MUTATION,
    { input: { name, preset: "minimal", mainLanguage: "en" } },
  );
  return save(createForm, ...fields);
}

async function save(form: Form, ...fields: object[]) {
  const { saveFormDraft } = await world.as.call<{ saveFormDraft: Form }>(
    SAVE_FORM_DRAFT_MUTATION,
    {
      id: form.id,
      input: { version: form.version, definition: definitionInput(...fields) },
    },
  );
  return saveFormDraft;
}

async function published(name: string, ...fields: object[]) {
  const form = await draft(name, ...fields);
  const { publishForm } = await world.as.call<{ publishForm: Form }>(
    PUBLISH_FORM_MUTATION,
    { id: form.id },
  );
  return publishForm;
}

const custom = (id: string, kind: string, more: object = {}) => ({
  id,
  source: "custom",
  kind,
  labels: en(id),
  ...more,
});

const choices = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `o${i}`, label: `O ${i}` }));

describe("createDocumentTemplateFromForm", () => {
  // A published form of one question, the blocks between its title and it.
  async function blocked(
    name: string,
    blocks: { id: string; [key: string]: unknown }[],
  ) {
    const form = await draft(name, custom("when", "date"));
    const [group] = definitionInput(custom("when", "date")).groups;
    const order = ["title", ...blocks.map((one) => one.id), "when"];
    const { saveFormDraft } = await world.as.call<{ saveFormDraft: Form }>(
      SAVE_FORM_DRAFT_MUTATION,
      {
        id: form.id,
        input: {
          version: form.version,
          definition: {
            title: en(name),
            groups: [{ ...group, blocks, order }],
          },
        },
      },
    );
    await world.as.call(PUBLISH_FORM_MUTATION, { id: saveFormDraft.id });
    return saveFormDraft.id;
  }

  test("prints a form's blocks, listing the conditional ones", async () => {
    const condition = {
      match: "all",
      rules: [{ question: "title", operator: "filled" }],
    };
    const formId = await blocked("With blocks", [
      { id: "note", kind: "text", texts: en("**Read** *this*\n\n- one") },
      { id: "warn", kind: "callout", texts: en("Careful"), condition },
      { id: "line", kind: "separator", condition },
    ]);
    const made = await generate({ formId });
    const result = made.data?.createDocumentTemplateFromForm;
    if (!result) throw new Error(JSON.stringify(made.errors));
    expect(result.template.fields.map((f) => f.id)).toEqual([
      "title",
      "when",
      "signature",
    ]);
    expect(result.conditionalBlocks).toEqual([
      { blockId: "warn", text: "Careful" },
    ]);
    expect(result.conditional).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  test("refuses a block the font cannot draw", async () => {
    const formId = await blocked("Foreign block", [
      { id: "note", kind: "text", texts: en("名前") },
    ]);
    const before = await stored();
    expect(codeOf(await generate({ formId }))).toBe(
      "documents.errors.unsupported-characters",
    );
    expect(await stored()).toEqual(before);
  });

  test("makes a template that publishes with its fields", async () => {
    const form = await published(
      "Intake",
      custom("when", "date", { required: true }),
      custom("how", "multiChoice", { options: choices(2) }),
      { id: "files", source: "attachments", labels: en("Files") },
    );
    const made = await generate({ formId: form.id });
    const result = made.data?.createDocumentTemplateFromForm;
    if (!result) throw new Error(JSON.stringify(made.errors));
    const { template, skipped, conditional } = result;
    expect(template).toMatchObject({ name: "Contact us", pageCount: 1 });
    expect(template.fields.map((one) => [one.id, one.kind])).toEqual([
      ["title", "text"],
      ["when", "date"],
      ["how_1", "checkbox"],
      ["how_2", "checkbox"],
      ["signature", "signature"],
    ]);
    expect(skipped.map((one) => [one.questionId, one.reason])).toEqual([
      ["files", "attachments"],
    ]);
    expect(conditional).toEqual([]);

    const { publishDocumentTemplate } = await world.as.call<{
      publishDocumentTemplate: { published: { fillableKey: string } };
    }>(Publish, { id: template.id });
    const key = publishDocumentTemplate.published.fillableKey;
    const response = await call(kit.app, `/media/documents/${key}`, {
      token: world.owner.token,
      organisation: world.organisation.id,
    });
    const file = await PDFDocument.load(await response.arrayBuffer());
    expect(
      file
        .getForm()
        .getFields()
        .map((one) => one.getName()),
    ).toEqual(template.fields.map((one) => one.id));
  });

  test("sets a group of two columns side by side", async () => {
    const form = await draft("Grid");
    const [group] = definitionInput(custom("when", "date")).groups;
    const { saveFormDraft } = await world.as.call<{ saveFormDraft: Form }>(
      SAVE_FORM_DRAFT_MUTATION,
      {
        id: form.id,
        input: {
          version: form.version,
          definition: {
            title: en("Grid"),
            groups: [{ ...group, columns: 2 }],
          },
        },
      },
    );
    await world.as.call(PUBLISH_FORM_MUTATION, { id: saveFormDraft.id });
    const made = await generate({ formId: saveFormDraft.id });
    const fields = made.data?.createDocumentTemplateFromForm.template.fields;
    const [title, when] = fields ?? [];
    expect(when?.y).toBe(title?.y ?? -1);
    expect(when?.x).toBeGreaterThan(title?.x ?? 1);
  });

  test("reads the published version, never the draft", async () => {
    const form = await published("Versions", custom("old", "text"));
    await save(form, custom("new", "text"));
    const made = await generate({ formId: form.id, name: "Mine" });
    const template = made.data?.createDocumentTemplateFromForm.template;
    expect(template?.name).toBe("Mine");
    expect(template?.fields.map((one) => one.id)).toEqual([
      "title",
      "old",
      "signature",
    ]);
  });

  test("refuses a form unpublished, archived or unknown", async () => {
    const unpublished = await draft("Draft only");
    const archived = await published("Old");
    await world.as.call(ARCHIVE_FORM_MUTATION, { id: archived.id });
    for (const [formId, code] of [
      [unpublished.id, "forms.errors.not-published"],
      [archived.id, "forms.errors.archived"],
      ["000000000000000000000000", "forms.errors.not-found"],
    ] as const) {
      expect(codeOf(await generate({ formId }))).toBe(code);
    }
  });

  test("refuses too many fields or an undrawable text, keeping nothing", async () => {
    const large = await published(
      "Large",
      custom("a", "multiChoice", { options: choices(50) }),
      custom("b", "multiChoice", { options: choices(50) }),
    );
    const foreign = await published(
      "Foreign",
      custom("c", "text", { labels: en("名前") }),
    );
    const before = await stored();
    expect(codeOf(await generate({ formId: large.id }))).toBe(
      "documents.errors.too-many-fields",
    );
    expect(codeOf(await generate({ formId: foreign.id }))).toBe(
      "documents.errors.unsupported-characters",
    );
    expect(await stored()).toEqual(before);
  });

  test("refuses over 50 pages and removes the file", async () => {
    // Five hundred short lines of help under each question.
    const helps = en("a\n".repeat(500).trim());
    const form = await published(
      "Endless",
      ...Array.from({ length: 8 }, (_, i) =>
        custom(`q${i}`, "text", { helps }),
      ),
    );
    const before = await stored();
    const made = await generate({ formId: form.id });
    expect(codeOf(made)).toBe("documents.errors.too-many-pages");
    expect(await stored()).toEqual(before);
  });

  test("is refused to who may not manage, or from elsewhere", async () => {
    const form = await published("Guarded");
    const member = kit.client(world.member.token, {
      organisation: world.organisation.id,
    });
    expect(codeOf(await generate({ formId: form.id }, member))).toBe(
      "auth.errors.forbidden",
    );
    const { owner, organisation } = world.other;
    const stranger = kit.client(owner.token, {
      organisation: organisation.id,
    });
    expect(codeOf(await generate({ formId: form.id }, stranger))).toBe(
      "forms.errors.not-found",
    );
  });
});
