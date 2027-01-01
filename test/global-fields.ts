import { fieldsFixture } from "~/fields";

const global = `id name kind options { id label } archivedAt
  labels { language label } helps { language label } projects { id }`;
const field = `id projectId global name types order archivedAt`;

export const ListGlobal = `query($all: Boolean) {
  globalCustomFields(includeArchived: $all) { ${global} }
}`;
export const CreateGlobal = `mutation($input: CreateGlobalCustomFieldInput!) {
  createGlobalCustomField(input: $input) { ${global} }
}`;
export const UpdateGlobal = `mutation($id: ID!, $input: UpdateGlobalCustomFieldInput!) {
  updateGlobalCustomField(id: $id, input: $input) { ${global} }
}`;
export const ArchiveGlobal = `mutation($id: ID!) {
  archiveGlobalCustomField(id: $id) { ${global} }
}`;
export const UnarchiveGlobal = `mutation($id: ID!) {
  unarchiveGlobalCustomField(id: $id) { ${global} }
}`;
export const UseGlobal = `mutation($fieldId: ID!, $projectId: ID!, $types: [IssueType!]) {
  useGlobalCustomField(fieldId: $fieldId, projectId: $projectId, types: $types) { ${field} }
}`;
export const SetTypes = `mutation($fieldId: ID!, $projectId: ID!, $types: [IssueType!]!) {
  setGlobalCustomFieldTypes(fieldId: $fieldId, projectId: $projectId, types: $types) { ${field} }
}`;
export const StopUsing = `mutation($fieldId: ID!, $projectId: ID!) {
  stopUsingGlobalCustomField(fieldId: $fieldId, projectId: $projectId)
}`;
export const MakeGlobal = `mutation($id: ID!, $projectId: ID!) {
  makeCustomFieldGlobal(id: $id, projectId: $projectId) { ${field} }
}`;
export const ProjectFields = `query($key: String!, $all: Boolean) {
  project(key: $key) { fields(includeArchived: $all) { ${field} } }
}`;

export interface Global {
  id: string;
  name: string;
  kind: string;
  options: { id: string; label: string }[];
  archivedAt: string | null;
  labels: { language: string; label: string }[];
  helps: { language: string; label: string }[];
  projects: { id: string }[];
}

export interface Used {
  id: string;
  projectId: string;
  global: boolean;
  name: string;
  types: string[];
  order: number;
  archivedAt: string | null;
}

// A project, with a way to make global fields and to use them in it.
export async function globalFixture() {
  const t = await fieldsFixture();
  const projectId = t.project.id;
  const create = async (name: string, kind = "text", more: object = {}) =>
    (
      await t.asOwner.call<{ createGlobalCustomField: Global }>(CreateGlobal, {
        input: { name, kind, ...more },
      })
    ).createGlobalCustomField;
  const use = (fieldId: string, to = projectId, types?: string[]) =>
    t.asOwner.attempt<{ useGlobalCustomField: Used }>(UseGlobal, {
      fieldId,
      projectId: to,
      types,
    });
  const stop = (fieldId: string, from = projectId) =>
    t.asOwner.attempt(StopUsing, { fieldId, projectId: from });
  // A global field the project uses.
  const used = async (name: string, kind = "text", more: object = {}) => {
    const field = await create(name, kind, more);
    await use(field.id);
    return field;
  };
  const listed = async (all = false) =>
    (
      await t.asOwner.call<{ globalCustomFields: Global[] }>(ListGlobal, {
        all,
      })
    ).globalCustomFields;
  const fields = async (all = false, key = t.project.key) =>
    (
      await t.asOwner.call<{ project: { fields: Used[] } }>(ProjectFields, {
        key,
        all,
      })
    ).project.fields;
  const another = async (key: string) =>
    (
      await t.asOwner.call<{ createProject: { id: string; key: string } }>(
        `mutation($input: CreateProjectInput!) { createProject(input: $input) { id key } }`,
        { input: { key, name: key } },
      )
    ).createProject;
  return { ...t, projectId, create, use, stop, used, listed, fields, another };
}
