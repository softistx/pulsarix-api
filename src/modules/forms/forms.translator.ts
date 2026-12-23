// The port to a machine translator. Nothing but a form's texts crosses it, with
// the glossary terms that occur in them: the two languages, each text under an
// id that means nothing outside the call, and how to render those terms. No
// organisation, project, account or reporter data.

export interface TranslatorRequest {
  from: string;
  to: string;
  texts: { id: string; text: string }[];
  // The organisation's terms of these texts; `translation` null means the term
  // is kept as it is. An estimate counts them.
  glossary: { term: string; translation: string | null }[];
}

export interface TranslatorAnswer {
  translations: { id: string; text: string }[];
  failures: { id: string; reason: string }[];
  // What the call was billed, failed texts included.
  tokens: number;
}

export interface Translator {
  // An upper bound of what `translate` would be billed, reserved against the
  // cap before the call.
  estimate(request: TranslatorRequest): number;
  // A throw means nothing was billed: an adapter billed for a failed call
  // answers `failures` with its `tokens` instead.
  translate(
    request: TranslatorRequest,
    signal?: AbortSignal,
  ): Promise<TranslatorAnswer>;
}
