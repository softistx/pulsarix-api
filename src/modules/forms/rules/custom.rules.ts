import type { FieldIssue } from "../../../core/shared/errors";
import {
  type CustomFieldDocument,
  foldedName,
  MAX_FIELDS,
  optionIssues,
} from "../../fields/public";
import type { FormDefinition, FormField, FormLanguage } from "../models";
import { textIn } from "./publication.rules";

// The project fields a publication needs: those the form names, and those it
// is to create, unless one of that name and kind is already there.

export interface FieldCreation {
  formFieldId: string;
  name: string;
  kind: CustomFieldDocument["kind"];
  options: { label: string; colour: string }[];
}

export interface CustomPlan {
  issues: FieldIssue[];
  // The form field id of each project field already there.
  found: Map<string, CustomFieldDocument>;
  create: FieldCreation[];
}

interface Planning extends CustomPlan {
  taken: Set<string>;
  existing: CustomFieldDocument[];
}

const refuse = (
  plan: Planning,
  field: FormField,
  path: string,
  code: FieldIssue["code"],
  params: FieldIssue["params"] = {},
) => {
  plan.issues.push({
    path: `fields.${field.id}.${path}`,
    code,
    params: { ...params, id: field.id },
  });
};

function named(plan: Planning, field: FormField, id: string) {
  const at = "customFieldId";
  const found = plan.existing.find((f) => f.id === id);
  if (!found) return refuse(plan, field, at, "fields.errors.not-found");
  if (found.archivedAt) {
    return refuse(plan, field, at, "fields.errors.archived");
  }
  if (found.kind === "person") {
    return refuse(plan, field, at, "validation.errors.invalid");
  }
  plan.found.set(field.id, found);
}

function wanted(plan: Planning, field: FormField, main: FormLanguage) {
  const given = field.newField;
  if (!given) {
    return refuse(plan, field, "customFieldId", "validation.errors.required");
  }
  const name = given.name ?? textIn(field.labels, main);
  // Its missing label is reported already (publication.rules.ts).
  if (!name) return;
  const key = foldedName(name);
  if (plan.taken.has(key)) {
    return refuse(plan, field, "newField.name", "forms.errors.duplicate");
  }
  plan.taken.add(key);
  const same = plan.existing.find((f) => f.nameKey === key);
  if (same?.archivedAt) {
    return refuse(plan, field, "newField.name", "fields.errors.archived");
  }
  if (same && same.kind !== given.kind) {
    return refuse(plan, field, "newField.name", "fields.errors.name-taken", {
      name,
    });
  }
  if (same) {
    plan.found.set(field.id, same);
    return;
  }
  for (const problem of optionIssues(given.kind, given.options)) {
    refuse(plan, field, `newField.${problem.path}`, problem.code);
  }
  plan.create.push({
    formFieldId: field.id,
    name,
    kind: given.kind,
    options: given.options.map(({ label, colour }) => ({ label, colour })),
  });
}

// A project field is shown once, however the form came to name it.
function sharedProblems(plan: Planning, fields: FormField[]) {
  const seen = new Set<string>();
  for (const field of fields) {
    const id = plan.found.get(field.id)?.id;
    if (!id) continue;
    if (seen.has(id)) {
      refuse(plan, field, "customFieldId", "forms.errors.duplicate");
    }
    seen.add(id);
  }
}

// `existing` is all the project's fields, archived ones included.
export function planCustom(
  definition: FormDefinition,
  main: FormLanguage,
  existing: CustomFieldDocument[],
): CustomPlan {
  const plan: Planning = {
    issues: [],
    found: new Map(),
    create: [],
    taken: new Set(),
    existing,
  };
  const fields = definition.groups
    .flatMap((group) => group.fields)
    .filter((field) => field.source === "custom");
  for (const field of fields) {
    if (field.customFieldId) named(plan, field, field.customFieldId);
    else wanted(plan, field, main);
  }
  sharedProblems(plan, fields);
  const active = existing.filter((f) => !f.archivedAt).length;
  for (const extra of plan.create.slice(Math.max(0, MAX_FIELDS - active))) {
    const field = fields.find((f) => f.id === extra.formFieldId);
    if (field) {
      refuse(plan, field, "newField", "fields.errors.too-many", {
        of: "fields",
        max: MAX_FIELDS,
      });
    }
  }
  return { issues: plan.issues, found: plan.found, create: plan.create };
}
