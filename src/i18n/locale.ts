import { i18n } from "./index";

// A language a mail or a text is written in: a BCP 47 tag (`en`, `fr`,
// `pt-BR`). Which ones ship is data (./shipped), not a type.
export type Locale = string;

// The request's language (Accept-Language, `lang`, cookie) among the shipped
// ones, else English.
export const localeOfRequest = (): Locale => i18n.language();
