// What other modules may import from forms.

export { holdingPublishedForms } from "./forms.assignment";
export { formNotLinked } from "./forms.errors";
export { refreshingForms } from "./forms.linked";
export { writingLinks } from "./forms.lock";
export {
  activeLink,
  type ListedForm,
  listedForms,
  type ProjectFormList,
  publishedForm,
} from "./forms.reads";
export {
  type FormRequests,
  type FormsMongo,
  type FormUsage,
  registerFormRequests,
  registerFormUsage,
} from "./forms.registry";
export { requeueTranslations } from "./forms.translation-requeue";
export type {
  FormBlock,
  FormCondition,
  FormDefinition,
  FormDocument,
  FormField,
  FormGroup,
  FormLanguage,
  FormMapping,
  FormProcessing,
  FormVersionDocument,
  LocalizedText,
  ProjectFormDocument,
  RequestType,
} from "./models";
export { blocksOf, orderOf } from "./rules/blocks.rules";
export {
  type Answer,
  shownQuestions,
} from "./rules/conditions.rules";
export { aliasedMappings } from "./rules/former-ids.rules";
export { effectiveSpan, isWide } from "./rules/grid.rules";
export { linkedMappings } from "./rules/linked.rules";
export {
  type MarkdownInline,
  type MarkdownNode,
  parseMarkdown,
} from "./rules/markdown.rules";
export {
  impactChoices,
  keptChoices,
  typeChoices,
} from "./rules/preset-texts.rules";
export { textIn } from "./rules/publication.rules";
export { typesOf } from "./rules/type-limit.rules";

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
