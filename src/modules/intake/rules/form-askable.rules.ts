import { isChoice } from "../../fields/public";
import { type FormField, keptChoices } from "../../forms/public";

export { keptChoices };

// What the widget can ask of a published field: what the public read draws, and
// so all the API may require of a submission.

// False for a custom question with no kind, one that picks a member or has
// nothing to choose from, and for a type or impact with no choice.
export function askable(field: FormField): boolean {
  if (field.source === "type" || field.source === "impact") {
    return keptChoices(field, field.source).length > 0;
  }
  if (field.source !== "custom") return true;
  if (!field.kind || field.kind === "person") return false;
  return !isChoice(field.kind) || field.options.length > 0;
}
