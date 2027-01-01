// The persisted operations of a form's public link (issue #454), spread into
// graphql/public.operations.ts.
export const publicLinkOperations = {
  publicFormLink: /* GraphQL */ `
    query publicFormLink($key: String!) {
      publicFormLink(key: $key) {
        organisationName
        organisation { name iconName hasLogo }
        projectName
        open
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
  publicFormChallenge: /* GraphQL */ `
    query publicFormChallenge($key: String!) {
      publicFormChallenge(key: $key) {
        token
        salt
        difficulty
        expiresAt
      }
    }
  `,
  submitPublicForm: /* GraphQL */ `
    mutation submitPublicForm(
      $key: String!
      $input: SubmitClientReportInput!
      $captcha: PublicCaptchaSolution!
    ) {
      submitPublicForm(key: $key, input: $input, captcha: $captcha) {
        reportId
        tracking
        files { slot role ticket expiresAt }
      }
    }
  `,
} as const;
