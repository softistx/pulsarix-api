import type { AuthApp } from "~/auth";
import { withProject } from "~/projects";

const TEXTS = "{ language label }";
const DEFINITION = `{
  title ${TEXTS} intro ${TEXTS} thanks ${TEXTS}
  groups {
    id title ${TEXTS} types
    fields {
      id source customFieldId newField { name kind } labels ${TEXTS} types
      required hidden hostKey customField { name kind options { id label } }
      choices { id } optionLabels { id labels ${TEXTS} }
    }
  }
}`;
const TRANSLATIONS = `languages translationSummary { complete unreviewed }
  translations { path language state text proposal reviewed failure }`;
const FORM = `id projectId name preset mainLanguage version unpublishedChanges
  ${TRANSLATIONS}
  draft ${DEFINITION} published { id number definition ${DEFINITION} }`;

export const CREATE_FORM_MUTATION = `mutation($input: CreateFormInput!) {
  createForm(input: $input) { ${FORM} }
}`;
export const FORM_QUERY = `query($id: ID!, $projectId: ID!) {
  form(id: $id, projectId: $projectId) { ${FORM} }
}`;
export const DUPLICATE_FORM_MUTATION = `mutation($id: ID!, $projectId: ID!, $name: String!) {
  duplicateForm(id: $id, projectId: $projectId, name: $name) { ${FORM} }
}`;
export const RENAME_FORM_MUTATION = `mutation($id: ID!, $projectId: ID!, $name: String!) {
  renameForm(id: $id, projectId: $projectId, name: $name) { ${FORM} }
}`;
export const SAVE_FORM_DRAFT_MUTATION = `mutation($id: ID!, $projectId: ID!, $input: SaveFormDraftInput!) {
  saveFormDraft(id: $id, projectId: $projectId, input: $input) { ${FORM} }
}`;
export const PUBLISH_FORM_MUTATION = `mutation($id: ID!, $projectId: ID!, $version: Int) {
  publishForm(id: $id, projectId: $projectId, version: $version) { ${FORM} }
}`;
export const DISCARD_FORM_DRAFT_MUTATION = `mutation($id: ID!, $projectId: ID!) {
  discardFormDraft(id: $id, projectId: $projectId) { ${FORM} }
}`;
export const SET_FORM_LANGUAGES_MUTATION = `mutation($id: ID!, $projectId: ID!, $languages: [Locale!]!) {
  setFormLanguages(id: $id, projectId: $projectId, languages: $languages) { ${FORM} }
}`;
export const TAKE_PROPOSAL_MUTATION = `mutation($id: ID!, $projectId: ID!, $language: Locale!, $path: String!) {
  takeFormTranslationProposal(id: $id, projectId: $projectId, language: $language, path: $path) { ${FORM} }
}`;
export const REVIEW_TRANSLATIONS_MUTATION = `mutation($id: ID!, $projectId: ID!, $language: Locale!) {
  reviewFormTranslations(id: $id, projectId: $projectId, language: $language) { ${FORM} }
}`;
export const DELETE_FORM_MUTATION = `mutation($id: ID!, $projectId: ID!) {
  deleteForm(id: $id, projectId: $projectId)
}`;

export interface Text {
  language: string;
  label: string;
}

export interface Field {
  id: string;
  source: string;
  customFieldId: string | null;
  newField: { name: string | null; kind: string } | null;
  customField: {
    name: string;
    kind: string;
    options: { id: string; label: string }[];
  } | null;
  labels: Text[];
  optionLabels: { id: string; labels: Text[] }[];
}

export interface Definition {
  title: Text[];
  groups: { id: string; fields: Field[] }[];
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
        input: { projectId, name, preset, mainLanguage: "en" },
      })
    ).createForm;
  const save = (form: Form, definition: object) =>
    asOwner.attempt<{ saveFormDraft: Form }>(SAVE_FORM_DRAFT_MUTATION, {
      id: form.id,
      projectId,
      input: { version: form.version, definition },
    });
  const publish = (form: Pick<Form, "id">, version?: number) =>
    asOwner.attempt<{ publishForm: Form }>(PUBLISH_FORM_MUTATION, {
      id: form.id,
      projectId,
      version,
    });
  const read = async (id: string) =>
    (await asOwner.call<{ form: Form }>(FORM_QUERY, { id, projectId })).form;
  return { ...context, create, save, publish, read };
}
