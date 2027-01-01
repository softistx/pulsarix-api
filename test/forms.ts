import type { AuthApp } from "~/auth";
import { withProject } from "~/projects";

const TEXTS = "{ language label }";
const DEFINITION = `{
  title ${TEXTS} intro ${TEXTS} thanks ${TEXTS}
  groups {
    id title ${TEXTS} types
    order blocks { id kind tone texts ${TEXTS} }
    fields {
      id source kind options { id label colour } labels ${TEXTS} types
      required hidden hostKey
      choices { id } optionLabels { id labels ${TEXTS} }
    }
  }
}`;
const TRANSLATIONS = `languages translationSummary { complete unreviewed }
  translations { path language state text proposal reviewed failure }`;
const FORM = `id name preset processing archivedAt mainLanguage version
  unpublishedChanges
  ${TRANSLATIONS}
  draft ${DEFINITION} published { id number definition ${DEFINITION} }`;

export const CREATE_FORM_MUTATION = `mutation($input: CreateFormInput!) {
  createForm(input: $input) { ${FORM} }
}`;
export const FORM_QUERY = `query($id: ID!) {
  form(id: $id) { ${FORM} }
}`;
export const DUPLICATE_FORM_MUTATION = `mutation($id: ID!, $name: String!) {
  duplicateForm(id: $id, name: $name) { ${FORM} }
}`;
export const RENAME_FORM_MUTATION = `mutation($id: ID!, $name: String!) {
  renameForm(id: $id, name: $name) { ${FORM} }
}`;
export const SAVE_FORM_DRAFT_MUTATION = `mutation($id: ID!, $input: SaveFormDraftInput!) {
  saveFormDraft(id: $id, input: $input) { ${FORM} }
}`;
export const PUBLISH_FORM_MUTATION = `mutation($id: ID!, $version: Int) {
  publishForm(id: $id, version: $version) { ${FORM} }
}`;
export const DISCARD_FORM_DRAFT_MUTATION = `mutation($id: ID!) {
  discardFormDraft(id: $id) { ${FORM} }
}`;
export const SET_FORM_LANGUAGES_MUTATION = `mutation($id: ID!, $languages: [Locale!]!) {
  setFormLanguages(id: $id, languages: $languages) { ${FORM} }
}`;
export const TAKE_PROPOSAL_MUTATION = `mutation($id: ID!, $language: Locale!, $path: String!) {
  takeFormTranslationProposal(id: $id, language: $language, path: $path) { ${FORM} }
}`;
export const REVIEW_TRANSLATIONS_MUTATION = `mutation($id: ID!, $language: Locale!) {
  reviewFormTranslations(id: $id, language: $language) { ${FORM} }
}`;
export const DELETE_FORM_MUTATION = `mutation($id: ID!) {
  deleteForm(id: $id)
}`;
export const ARCHIVE_FORM_MUTATION = `mutation($id: ID!) {
  archiveForm(id: $id) { ${FORM} }
}`;
export const LINK_FORM_MUTATION = `mutation($projectId: ID!, $formId: ID!) {
  linkForm(projectId: $projectId, formId: $formId) { id }
}`;

export interface Text {
  language: string;
  label: string;
}

export interface Field {
  id: string;
  source: string;
  kind: string | null;
  options: { id: string; label: string; colour: string }[];
  labels: Text[];
  optionLabels: { id: string; labels: Text[] }[];
}

export interface Definition {
  title: Text[];
  groups: {
    id: string;
    order: string[];
    blocks: { id: string; kind: string; tone: string | null; texts: Text[] }[];
    fields: Field[];
  }[];
}

export interface Translation {
  path: string;
  language: string;
  state: string;
  text: string | null;
  proposal: string | null;
  reviewed: boolean;
  failure: string | null;
}

export interface Form {
  languages: string[];
  translations: Translation[];
  translationSummary: { complete: string[]; unreviewed: string[] };
  id: string;
  name: string;
  preset: string;
  processing: string;
  archivedAt: string | null;
  mainLanguage: string;
  version: number;
  unpublishedChanges: boolean;
  draft: Definition;
  published: { id: string; number: number; definition: Definition } | null;
}

export const fieldsOf = (definition: Definition) =>
  definition.groups.flatMap((group) => group.fields);

export const en = (label: string): Text[] => [{ language: "en", label }];

// A title field, and the fields given, in one group.
export const definitionInput = (...fields: object[]) => ({
  title: en("Contact us"),
  groups: [
    {
      id: "main",
      fields: [
        { id: "title", source: "title", required: true, labels: en("Title") },
        ...fields,
      ],
    },
  ],
});

// A project, its owner, and the calls a forms spec makes.
export async function withForms(kit: AuthApp) {
  const context = await withProject(kit);
  const { asOwner, project } = context;
  const projectId = project.id;
  const create = async (name: string, preset = "minimal") =>
    (
      await asOwner.call<{ createForm: Form }>(CREATE_FORM_MUTATION, {
        input: { name, preset, mainLanguage: "en" },
      })
    ).createForm;
  const save = (form: Form, definition: object) =>
    asOwner.attempt<{ saveFormDraft: Form }>(SAVE_FORM_DRAFT_MUTATION, {
      id: form.id,
      input: { version: form.version, definition },
    });
  const publish = (form: Pick<Form, "id">, version?: number) =>
    asOwner.attempt<{ publishForm: Form }>(PUBLISH_FORM_MUTATION, {
      id: form.id,
      version,
    });
  const read = async (id: string) =>
    (await asOwner.call<{ form: Form }>(FORM_QUERY, { id })).form;
  const link = (formId: string, to = projectId) =>
    asOwner.attempt(LINK_FORM_MUTATION, { projectId: to, formId });
  return { ...context, create, save, publish, read, link };
}
