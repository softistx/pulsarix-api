import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import { formsResolvers } from "./forms.resolver";
import formsTypeDefs from "./graphql/forms.graphqls" with { type: "text" };
import translationsTypeDefs from "./graphql/translations.graphqls" with {
  type: "text",
};
import {
  forms,
  formTranslations,
  formVersions,
  translationUsage,
} from "./models";

// The request forms a project shows its reporters. It owns no permission:
// reading follows `project:read`, writing `project:manage`.
export const formsModule = defineModule({
  name: "forms",
  dependsOn: [
    "access",
    "organisations",
    "projects",
    "fields",
    "languages",
    "glossary",
  ],
  collections: { forms, formTranslations, formVersions, translationUsage },
  typeDefs: [formsTypeDefs, translationsTypeDefs],
  resolvers: formsResolvers as never,
  codes: defineCodes("forms", [
    "not-found",
    "name-taken",
    "too-many",
    "stale-version",
    "in-use",
    "not-published",
    "project-archived",
    "duplicate",
    "title-field",
    "not-limitable",
    "host-key-required",
    "type-field-required",
    "main-language",
    "language-has-texts",
    "language-not-listed",
    "no-proposal",
    "translation-unavailable",
    "translation-cap-reached",
  ]),
});
