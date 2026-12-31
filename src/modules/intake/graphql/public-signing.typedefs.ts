// A signing link (the documents module): what the signer's page reads through
// the token, and the refusal.
export const publicSigningTypeDefs = /* GraphQL */ `
  "Where the document stands; a cancelled link answers as an unknown one."
  enum SigningState {
    opened
    signed
    declined
    expired
  }

  "A field on a page; positions are fractions of the page from its top left."
  type SigningField {
    id: String!
    kind: String!
    label: String!
    required: Boolean!
    options: [String!]! @listSize(assumedSize: 5)
    page: Int!
    x: Float!
    y: Float!
    width: Float!
    height: Float!
  }

  type SigningDocument {
    state: SigningState!
    organisationName: String!
    documentName: String!
    signerName: String!
    signerLanguage: Locale!
    sentAt: String!
    expiresAt: String!
    declinedAt: String
    "Null, and no field, once the document can no longer be signed."
    pageCount: Int
    fields: [SigningField!]! @listSize(assumedSize: 20)
  }

  extend type Query {
    "documents.errors.link-not-found for an unknown, replaced or cancelled link."
    signingDocument(token: String!): SigningDocument!
  }

  extend type Mutation {
    "documents.errors.link-closed once it can no longer be signed."
    declineSigningDocument(token: String!, reason: String): Boolean!
  }
`;
