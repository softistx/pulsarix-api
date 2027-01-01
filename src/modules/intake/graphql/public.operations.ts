import { publicLinkOperations } from "./public-link.operations";
import { publicSigningOperations } from "./public-signing.operations";

// The operations the endpoint runs, by id. A client sends `{ "id": ...,
// "variables": ... }`, never a document.
export const persistedOperations = {
  ...publicLinkOperations,
  ...publicSigningOperations,
  widgetConfig: /* GraphQL */ `
    query widgetConfig($publicKey: String!) {
      widgetConfig(publicKey: $publicKey) {
        projectName
        locale
        enabled
        attachments
      }
    }
  `,
  widgetTexts: /* GraphQL */ `
    query widgetTexts($publicKey: String!, $language: Locale!) {
      widgetTexts(publicKey: $publicKey, language: $language) {
        language
        version
        entries
      }
    }
  `,
  widgetForm: /* GraphQL */ `
    query widgetForm($publicKey: String!) {
      widgetForm(publicKey: $publicKey) {
        projectName
        locale
        enabled
        attachments
        form {
          formVersionId
          title
          intro
          thanks
          groups {
            id
            title
            help
            columns
            order
            condition { match rules { question operator values } }
            types
            fields {
              id
              source
              kind
              required
              hidden
              multiline
              width
              span
              newLine
              code
              condition { match rules { question operator values } }
              types
              hostKey
              label
              help
              choices { id code label colour }
            }
            blocks {
              id
              kind
              tone
              text
              condition { match rules { question operator values } }
            }
          }
        }
      }
    }
  `,
  widgetForms: /* GraphQL */ `
    query widgetForms($publicKey: String!) {
      widgetForm(publicKey: $publicKey) {
        projectName
        locale
        enabled
        attachments
        forms {
          id
          formVersionId
          title
          intro
          thanks
          groups {
            id
            title
            help
            columns
            order
            condition { match rules { question operator values } }
            types
            fields {
              id
              source
              kind
              required
              hidden
              multiline
              width
              span
              newLine
              code
              condition { match rules { question operator values } }
              types
              hostKey
              label
              help
              choices { id code label colour }
            }
            blocks {
              id
              kind
              tone
              text
              condition { match rules { question operator values } }
            }
          }
        }
      }
    }
  `,
  submitClientReport: /* GraphQL */ `
    mutation submitClientReport(
      $publicKey: String!
      $input: SubmitClientReportInput!
    ) {
      submitClientReport(publicKey: $publicKey, input: $input) {
        reportId
        tracking
        files {
          slot
          role
          ticket
          expiresAt
        }
      }
    }
  `,
  clientReportStatus: /* GraphQL */ `
    query clientReportStatus($token: String) {
      clientReportStatus(token: $token) {
        organisation { name iconName hasLogo }
        state
        publicState
        declineReason
        title
        createdAt
        replies {
          at
          body
        }
        files {
          id
          role
          name
          thumbnailUrl
        }
        id
        description
        impact
        type
        thread { id from body at files { id name thumbnailUrl } }
        handler { name avatarUrl isOrganisation }
        timeline { __typename ... on RequestMessage { id from body at files { id name thumbnailUrl } } ... on RequestEvent { id kind at state reason handler { name avatarUrl isOrganisation } } }
        canReply
        canReopen
        resolvedAt
        emailsOn
      }
    }
  `,
  myRequests: /* GraphQL */ `
    query myRequests($publicKey: String!, $filter: RequestFilter, $first: Int, $after: ID) {
      myRequests(publicKey: $publicKey, filter: $filter, first: $first, after: $after) {
        nodes {
        id
        title
        publicState
        impact
        type
        createdAt
        declineReason
        excerpt
        unread
        handler { name avatarUrl isOrganisation }
      }
        counts { open resolved declined all }
        unread
        emailsOn
        endCursor
        hasNextPage
      }
    }
  `,
  request: /* GraphQL */ `
    query request($publicKey: String!, $id: ID!) {
      request(publicKey: $publicKey, id: $id) {
        id title description publicState impact type createdAt declineReason unread
        thread { id from body at files { id name thumbnailUrl } }
        handler { name avatarUrl isOrganisation }
        timeline { __typename ... on RequestMessage { id from body at files { id name thumbnailUrl } } ... on RequestEvent { id kind at state reason handler { name avatarUrl isOrganisation } } }
        files { id name thumbnailUrl }
        canReply canReopen resolvedAt emailsOn
      }
    }
  `,
  requestAnswers: /* GraphQL */ `
    query requestAnswers($publicKey: String!, $id: ID!) {
      requestAnswers(publicKey: $publicKey, id: $id) {
        fieldId source group label kind text number date options
      }
    }
  `,
  trackingAnswers: /* GraphQL */ `
    query trackingAnswers($token: String) {
      trackingAnswers(token: $token) {
        fieldId source group label kind text number date options
      }
    }
  `,
  replyToRequest: /* GraphQL */ `
    mutation replyToRequest($publicKey: String!, $id: ID!, $input: RequestReplyInput!) {
      replyToRequest(publicKey: $publicKey, id: $id, input: $input) {
        messageId
        files { slot role ticket expiresAt }
      }
    }
  `,
  resolveRequest: /* GraphQL */ `
    mutation resolveRequest($publicKey: String!, $id: ID!) {
      resolveRequest(publicKey: $publicKey, id: $id) {
        id
        title
        publicState
        impact
        type
        createdAt
        declineReason
        unread
        handler { name avatarUrl isOrganisation }
      }
    }
  `,
  reopenRequest: /* GraphQL */ `
    mutation reopenRequest($publicKey: String!, $id: ID!) {
      reopenRequest(publicKey: $publicKey, id: $id) {
        id
        title
        publicState
        impact
        type
        createdAt
        declineReason
        unread
        handler { name avatarUrl isOrganisation }
      }
    }
  `,
  markRequestRead: /* GraphQL */ `
    mutation markRequestRead($publicKey: String!, $id: ID!) {
      markRequestRead(publicKey: $publicKey, id: $id) { count }
    }
  `,
  setRequestEmails: /* GraphQL */ `
    mutation setRequestEmails($publicKey: String!, $on: Boolean!) {
      setRequestEmails(publicKey: $publicKey, on: $on)
    }
  `,
  eraseMyData: /* GraphQL */ `
    mutation eraseMyData($publicKey: String!) {
      eraseMyData(publicKey: $publicKey) { requests }
    }
  `,
  trackingReply: /* GraphQL */ `
    mutation trackingReply($input: RequestReplyInput!) {
      trackingReply(input: $input) {
        messageId
        files { slot role ticket expiresAt }
      }
    }
  `,
  trackingResolve: /* GraphQL */ `
    mutation trackingResolve {
      trackingResolve {
        id
        title
        publicState
        impact
        type
        createdAt
        declineReason
        unread
        handler { name avatarUrl isOrganisation }
      }
    }
  `,
  trackingReopen: /* GraphQL */ `
    mutation trackingReopen {
      trackingReopen {
        id
        title
        publicState
        impact
        type
        createdAt
        declineReason
        unread
        handler { name avatarUrl isOrganisation }
      }
    }
  `,
  trackingErase: /* GraphQL */ `
    mutation trackingErase {
      trackingErase { requests }
    }
  `,
  trackingEmails: /* GraphQL */ `
    mutation trackingEmails($on: Boolean!) {
      trackingEmails(on: $on)
    }
  `,
} as const;
export type PersistedId = keyof typeof persistedOperations;

// The operations of the tracking page: for the UI server only (no `Origin`,
// the client header), the tracking token in `x-pulsarix-tracking`.
export const trackingOperations: ReadonlySet<PersistedId> = new Set([
  "clientReportStatus",
  "trackingAnswers",
  "trackingReply",
  "trackingResolve",
  "trackingReopen",
  "trackingErase",
  "trackingEmails",
]);

// The operations of a form's public link: for the UI server only too.
export const linkOperations: ReadonlySet<PersistedId> = new Set([
  "publicFormLink",
  "publicFormChallenge",
  "submitPublicForm",
]);

// The operations of a signing link: for the UI server only too.
export const signingOperations: ReadonlySet<PersistedId> = new Set([
  "signingDocument",
  "declineSigningDocument",
  "signDocument",
]);
