// The answers of a request sent with a custom form, on /public/graphql
// (appended in graphql/public-form.typedefs.ts): what the reporter sends, and
// reads back. At most 30 fields a form.

export const publicAnswerTypeDefs = /* GraphQL */ `
  extend input SubmitClientReportInput {
    "The \`formVersionId\` of the form the reporter answered; \`answers\` needs it."
    formVersionId: ID
    "At most 30: the form's fields."
    answers: [FormAnswerInput!]
  }

  "One field's answer: the value member of the field's kind, none for a predefined field."
  input FormAnswerInput {
    fieldId: ID!
    text: String
    number: Float
    "\`YYYY-MM-DD\`, or an ISO 8601 date-time."
    date: String
    optionIds: [ID!]
    "Supplied by the host page. Left out: true for a hidden field, else false."
    fromHost: Boolean
  }

  extend type Query {
    "The answers of one of the reporter's requests, without those the host supplied to hidden fields."
    requestAnswers(publicKey: String!, id: ID!): [RequestAnswer!]!
      @listSize(assumedSize: 30)
    "The same for the tracking page."
    trackingAnswers(token: String): [RequestAnswer!]!
      @listSize(assumedSize: 30)
  }

  type RequestAnswer {
    fieldId: ID!
    source: PublicFormSource!
    group: String
    label: String!
    "Null for a predefined field, whose value is on the request itself."
    kind: PublicFieldKind
    text: String
    number: Float
    date: String
    "The labels of the chosen options."
    options: [String!]! @listSize(assumedSize: 10)
  }
`;
