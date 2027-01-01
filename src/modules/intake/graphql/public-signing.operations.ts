// The persisted operations of a signing link, spread into
// graphql/public.operations.ts.
export const publicSigningOperations = {
  signingDocument: /* GraphQL */ `
    query signingDocument($token: String!) {
      signingDocument(token: $token) {
        state
        organisationName
        organisation { name iconName hasLogo }
        documentName
        signerName
        signerLanguage
        sentAt
        expiresAt
        declinedAt
        signedAt
        consentText
        pageCount
        fields { id kind label required options page x y width height }
      }
    }
  `,
  declineSigningDocument: /* GraphQL */ `
    mutation declineSigningDocument($token: String!, $reason: String) {
      declineSigningDocument(token: $token, reason: $reason)
    }
  `,
  signDocument: /* GraphQL */ `
    mutation signDocument($token: String!, $input: SignDocumentInput!) {
      signDocument(token: $token, input: $input)
    }
  `,
} as const;
