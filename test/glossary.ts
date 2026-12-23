export interface Term {
  id: string;
  term: string;
  sourceLanguage: string;
  keepAsIs: boolean;
  translations: { language: string; label: string }[];
  version: number;
}

export const TERM_FIELDS =
  "id term sourceLanguage keepAsIs translations { language label } version";

export const CREATE_TERM_MUTATION = `mutation($input: CreateGlossaryTermInput!) {
  createGlossaryTerm(input: $input) { ${TERM_FIELDS} }
}`;
export const UPDATE_TERM_MUTATION = `mutation($id: ID!, $input: UpdateGlossaryTermInput!) {
  updateGlossaryTerm(id: $id, input: $input) { ${TERM_FIELDS} }
}`;
export const DELETE_TERM_MUTATION = `mutation($id: ID!) {
  deleteGlossaryTerm(id: $id)
}`;
export const ALWAYS_TRANSLATE_MUTATION = `mutation($input: AlwaysTranslateInput!) {
  alwaysTranslate(input: $input) { ${TERM_FIELDS} }
}`;
export const TERMS_QUERY = `query { glossaryTerms { ${TERM_FIELDS} } }`;

// "Always translate `term` (English) as `label` (French)".
export const correction = (term: string, label: string) => ({
  sourceLanguage: "en",
  term,
  language: "fr",
  label,
});
