import { kit, withProject } from "~/issues";

const shown = "fieldId kind text number date optionIds personId";

export const CreateField = `mutation($input: CreateCustomFieldInput!) {
  createCustomField(input: $input) { id options { id label } }
}`;
export const UpdateField = `mutation($id: ID!, $input: UpdateCustomFieldInput!, $projectId: ID!) {
  updateCustomField(id: $id, input: $input, projectId: $projectId) { id }
}`;
export const ArchiveField = `mutation($id: ID!, $projectId: ID!) {
  archiveCustomField(id: $id, projectId: $projectId) { id }
}`;
export const SetFields = `mutation($issueId: ID!, $values: [IssueFieldValueInput!]!, $projectId: ID!) {
  setIssueFields(issueId: $issueId, values: $values, projectId: $projectId) { id fields { ${shown} } }
}`;
export const ReadFields = `query($key: String!) { issue(key: $key) { fields { ${shown} } } }`;
export const SetType = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;
export const BulkFields = `mutation($ids: [ID!]!, $input: BulkUpdateIssueInput!, $projectId: ID!) {
  updateIssues(ids: $ids, input: $input, projectId: $projectId) {
    updated { id priority fields { ${shown} } }
    failures { id code }
  }
}`;
export const Activity = `query($issueId: ID) {
  activity(issueId: $issueId) { nodes { verb changes { field from to } } }
}`;

export interface Shown {
  fieldId: string;
  kind: string;
  text: string | null;
  number: number | null;
  date: string | null;
  optionIds: string[] | null;
  personId: string | null;
}
export interface SpecField {
  id: string;
  options: { id: string; label: string }[];
}
export interface Choice extends SpecField {
  option: (label: string) => string;
}

export { kit };

// A project with a way to make fields and to set and read values.
export async function fieldsFixture() {
  const t = await withProject();
  const projectId = t.project.id;
  const add = async (
    name: string,
    kind = "text",
    more: {
      options?: string[] | undefined;
      types?: string[];
    } = {},
  ): Promise<Choice> => {
    const { createCustomField: field } = await t.asOwner.call<{
      createCustomField: SpecField;
    }>(CreateField, {
      input: {
        projectId,
        name,
        kind,
        types: more.types,
        options: more.options?.map((label) => ({ label, colour: "#336699" })),
      },
    });
    const option = (label: string) =>
      field.options.find((o) => o.label === label)?.id ?? "";
    return { ...field, option };
  };
  const set = async (issueId: string, values: unknown[]) =>
    (
      await t.asOwner.call<{ setIssueFields: { fields: Shown[] } }>(SetFields, {
        issueId,
        values,
        projectId,
      })
    ).setIssueFields.fields;
  const attempt = (issueId: string, values: unknown[]) =>
    t.asOwner.attempt(SetFields, { issueId, values, projectId });
  const read = async (key: string) =>
    (await t.asOwner.call<{ issue: { fields: Shown[] } }>(ReadFields, { key }))
      .issue.fields;
  const retype = (id: string, type: string) =>
    t.asOwner.call(SetType, { id, input: { type }, projectId });
  return { ...t, add, set, attempt, read, retype };
}
