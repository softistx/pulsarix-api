// What other modules may import from forms.

export { holdingPublishedForm } from "./forms.assignment";
export { type FormUsage, registerFormUsage } from "./forms.registry";
export type {
  FormDefinition,
  FormDocument,
  FormField,
  FormGroup,
  FormLanguage,
  FormVersionDocument,
  LocalizedText,
  RequestType,
} from "./models";
export { impactChoices, typeChoices } from "./rules/preset-texts.rules";
export { textIn } from "./rules/publication.rules";

import type { TranslationSetup } from "./forms.translation-setup";

export { aiTranslator } from "./forms.ai-translator";
export {
  type TranslationSetup,
  useTranslation,
} from "./forms.translation-setup";
export type { Translator, TranslatorRequest } from "./forms.translator";

// The worker opens the database and Redis, so it is loaded when started.
export async function startTranslationWorker(setup: TranslationSetup) {
  const { startTranslationWorker: start } = await import("./forms.worker");
  return start(setup);
}
