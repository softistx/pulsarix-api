// The persisted operations of a signing link, spread into
// graphql/public.operations.ts.
export const publicSigningOperations = {
  signingDocument: /* GraphQL */ `
    query signingDocument($token: String!) {
      signingDocument(token: $token) {
        state
        organisationName
        documentName
        signerName
        signerLanguage
        sentAt
        expiresAt
        declinedAt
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
} as const;
