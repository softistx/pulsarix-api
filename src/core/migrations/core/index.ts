import { languagesSeed } from "./2026-12-23-languages.migration";
import { widgetKeyForms } from "./2026-12-25-widget-key-forms.migration";

// The data migrations of the CORE database, in execution order, run at boot and
// recorded there by id. It only grows, as the organisations' list does
// (../index.ts), and follows its rules.
export const coreMigrations = [languagesSeed, widgetKeyForms];
