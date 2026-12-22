import type { Action } from "./automations.model";

// A stored action as `AutomationAction` shows it: a custom field's value with
// every member its kind could read.
export function actionView(action: Action) {
  const { custom, customKind } = action;
  return {
    ...action,
    customValue:
      custom && customKind
        ? {
            fieldId: custom.fieldId,
            kind: customKind,
            text: custom.value?.text ?? null,
            number: custom.value?.number ?? null,
            date: custom.value?.date ?? null,
            optionIds: custom.value?.optionIds ?? null,
            personId: custom.value?.personId ?? null,
          }
        : null,
  };
}
