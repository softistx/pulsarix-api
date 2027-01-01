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
    organisation: PublicOrganisation!
    documentName: String!
    signerName: String!
    signerLanguage: Locale!
    sentAt: String!
    expiresAt: String!
    declinedAt: String
    signedAt: String
    "The sentence signing accepts, in the signer's language: show it as is."
    consentText: String!
    "Null, and no field, once the document can no longer be signed."
    pageCount: Int
    fields: [SigningField!]! @listSize(assumedSize: 20)
  }

  input SigningValueInput {
    fieldId: String!
    "A date as YYYY-MM-DD, a box as true or false; blank for no value."
    value: String!
  }

  """
  A text holds 200 characters, a long text 2000, all of them together 8000.
  The signature is a PNG of at most 64 KB and 2000 by 1000 pixels, in base64.
  """
  input SignDocumentInput {
    values: [SigningValueInput!]!
    consent: Boolean!
    signature: String!
  }

  extend type Query {
    "documents.errors.link-not-found for an unknown, replaced or cancelled link."
    signingDocument(token: String!): SigningDocument!
  }

  extend type Mutation {
    "documents.errors.link-closed once it can no longer be signed."
    declineSigningDocument(token: String!, reason: String): Boolean!
    """
    Signs the document, once. Every refused value comes at once, at
    values.<fieldId>, consent or signature. documents.errors.link-closed once
    it can no longer be signed; documents.errors.signing-failed when nothing
    was signed and it may be tried again.
    """
    signDocument(token: String!, input: SignDocumentInput!): Boolean!
  }
`;
