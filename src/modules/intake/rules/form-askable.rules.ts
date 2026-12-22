import type { CustomFieldDocument } from "../../fields/public";
import { type FormField, impactChoices, typeChoices } from "../../forms/public";

// What the widget can ask of a published field: what the public read draws, and
// so all the API may require of a submission.

export const PRESET_CHOICES = { type: typeChoices, impact: impactChoices };

// The kept choices of `type` or `impact`, all of them when none is listed.
export function keptChoices(field: FormField, source: "type" | "impact") {
  const presets = new Map(
    PRESET_CHOICES[source].map((one) => [one.id, one.labels]),
  );
  const listed =
    field.choices.length > 0 ? field.choices : PRESET_CHOICES[source];
  return listed.flatMap((choice) => {
    const preset = presets.get(choice.id);
    return preset ? [{ id: choice.id, labels: choice.labels, preset }] : [];
  });
}

// False for a custom field whose project field is gone or archived, picks a
// member or has nothing to choose from, and for a type or impact with no choice.
export function askable(
  field: FormField,
  projectFields: ReadonlyMap<string, CustomFieldDocument>,
): boolean {
  if (field.source === "type" || field.source === "impact") {
    return keptChoices(field, field.source).length > 0;
  }
  if (field.source !== "custom") return true;
  const current = projectFields.get(field.customFieldId ?? "");
  if (!current || current.archivedAt || current.kind === "person") return false;
  return !current.kind.endsWith("Choice") || current.options.length > 0;
}
