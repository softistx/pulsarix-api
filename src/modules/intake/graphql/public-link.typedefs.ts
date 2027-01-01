// A form's public link, on /public/graphql (issue #454): for the UI's server
// only, the link's key in the arguments. The form and the submission are the
// widget's own types.
export const publicLinkTypeDefs = /* GraphQL */ `
  extend type Query {
    "The page of a public link; 404 for an unknown or revoked one."
    publicFormLink(key: String!): PublicFormLink!
    "A captcha challenge bound to the link; answered once."
    publicFormChallenge(key: String!): PublicFormChallenge!
  }

  extend type Mutation {
    "A request through a public link: the widget's input and a solved captcha."
    submitPublicForm(
      key: String!
      input: SubmitClientReportInput!
      captcha: PublicCaptchaSolution!
    ): SubmittedReport!
  }

  type PublicFormLink {
    organisationName: String!
    organisation: PublicOrganisation!
    projectName: String!
    "Null when \`open\` is false."
    form: PublicForm
    "Whether a request can be sent."
    open: Boolean!
  }

  "A proof-of-work challenge (@softistx/captcha, \`solve\`)."
  type PublicFormChallenge {
    token: String!
    salt: String!
    "Leading zero bits of the hash."
    difficulty: Int!
    expiresAt: String!
  }

  input PublicCaptchaSolution {
    token: String!
    nonce: String!
  }
`;
