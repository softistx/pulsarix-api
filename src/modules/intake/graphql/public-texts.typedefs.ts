// The widget's texts in a further language, on /public/graphql (appended to
// graphql/public.typedefs.ts): the widget embeds English and French.

export const publicTextsTypeDefs = /* GraphQL */ `
  scalar Locale
  scalar JSONObject

  extend type Query {
    "The widget's texts the database holds in one language."
    widgetTexts(publicKey: String!, language: Locale!): TextCatalogue!
  }

  type TextCatalogue {
    language: Locale!
    "Changes when one of these texts does."
    version: String!
    "A flat object, key to ICU message."
    entries: JSONObject!
  }
`;
