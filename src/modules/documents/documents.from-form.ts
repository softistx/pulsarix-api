// A published form made into the parts of a template: its name, its PDF and
// its fields, or why it cannot be.
import { textFor } from "../../i18n/chain";
import { say } from "../../i18n/say";
import type { FormDefinition } from "../forms/public";
import { tooManyFields, unsupportedCharacters } from "./documents.errors";
import { drawable, writeFormPdf } from "./documents.pdf";
import { formContent, MAX_FIELDS, MAX_NAME, printedTexts } from "./rules";

export interface FromFormInput {
  formId: string;
  name?: string | null | undefined;
  language: string;
}

interface PublishedForm {
  name: string;
  mainLanguage: string;
  definition: FormDefinition;
}

export async function generatedDocument(
  form: PublishedForm,
  input: FromFormInput,
) {
  const { definition, mainLanguage } = form;
  const { language } = input;
  const content = formContent(definition, {
    language,
    mainLanguage,
    signature: say("document.form.signature", language),
  });
  const inputs = content.sections.flatMap((section) =>
    section.questions.flatMap((question) => question.inputs),
  );
  // The signature is a field too.
  if (inputs.length + 1 > MAX_FIELDS) throw tooManyFields();
  const draws = await drawable();
  if (!printedTexts(content).every(draws)) throw unsupportedCharacters();
  const title = textFor(definition.title, language, mainLanguage);
  const name = (input.name?.trim() || title?.trim() || form.name)
    .slice(0, MAX_NAME)
    .trim();
  const { bytes, fields } = await writeFormPdf(content);
  const { skipped, conditional } = content;
  return { bytes, fields, name, skipped, conditional };
}
