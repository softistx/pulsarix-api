import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import { formsResolvers } from "./forms.resolver";
import formsTypeDefs from "./graphql/forms.graphqls" with { type: "text" };
import translationsTypeDefs from "./graphql/translations.graphqls" with {
  type: "text",
};
import {
  formLocks,
  forms,
  formTranslations,
  formVersions,
  projectForms,
  translationUsage,
} from "./models";

// The organisation's request forms and their links to the projects that show
// them. It owns no permission: reading follows `project:read`, writing a form
// `organisation:manage`, and linking one to a project `project:manage`.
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
  collections: {
    forms,
    formTranslations,
    formVersions,
    translationUsage,
    projectForms,
    formLocks,
  },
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
    "archived",
    "has-requests",
    "too-many-links",
    "not-linked",
    "invalid-mapping",
    "condition-broken",
    "condition-operator",
    "condition-block",
    "code-reserved",
    "linked-not-found",
    "linked-person",
    "linked-archived",
  ]),
});
