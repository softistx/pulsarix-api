// What the generic GraphQL tools never show nor run on /mcp: the account and
// sign-in operations, the second factor, the organisation's administration
// (members, invitations, widget keys) and the live subscriptions (/mcp is
// stateless, POST only). The resolvers stay the real barrier: this list only
// trims what `graphql_schema` shows and what a tool may name.
export const mcpExclusions: readonly string[] = [
  "Subscription.*",
  "Query.authConfig",
  "Query.invitations",
  "Query.widgetKeys",
  "Form.widgetKeys",
  "ProjectForm.publicLink",
  // The operators' console: a person's work in the browser, never a tool's.
  ...[
    "operatorRole",
    "operators",
    "operatorInvitations",
    "platformLog",
    "platformOrganisations",
    "platformOrganisation",
  ].map((name) => `Query.${name}`),
  "Operator.*",
  "OperatorInvitation.*",
  "PlatformLogEntry.*",
  "PlatformLogTarget.*",
  "PlatformLogPage.*",
  "PlatformOrganisation.*",
  "PlatformOrganisationPage.*",
  ...[
    "inviteOperator",
    "resendOperatorInvitation",
    "revokeOperatorInvitation",
    "acceptOperatorInvitation",
    "changeOperatorRole",
    "revokeOperator",
    "suspendOrganisation",
    "restoreOrganisation",
    "acceptInvitation",
    "subscribePush",
    "unsubscribePush",
    "activateSecondFactor",
    "alwaysTranslate",
    "changeMemberRole",
    "changePassword",
    "confirmEmailVerification",
    "confirmMagicLink",
    "confirmSecondFactor",
    "confirmStepUp",
    "createGlossaryTerm",
    "createOrganisation",
    "createWidgetKey",
    "deleteGlossaryTerm",
    "disableSecondFactor",
    "enrollSecondFactor",
    "generateWidgetIdentitySecret",
    "renewFormPublicLink",
    "setFormPublicLink",
    "inviteMember",
    "recoverSecondFactor",
    "removeMember",
    "requestEmailVerification",
    "requestMagicLink",
    "requestPasswordReset",
    "requestStepUp",
    "resendInvitation",
    "resetPassword",
    "revokeInvitation",
    "revokeWidgetKey",
    "rotateWidgetKey",
    "setSecondFactorRequired",
    "signIn",
    "signOut",
    "signUp",
    "updateGlossaryTerm",
    "updateOrganisation",
    "updateViewer",
    "updateWidgetKey",
  ].map((name) => `Mutation.${name}`),
];

// A token limited to `mcp:read` loses every write in the schema it is shown.
export const mcpVisibleFor = ({
  context,
}: {
  context: { scopes: readonly string[] };
}) => ({
  exclude: context.scopes.includes("mcp:write") ? [] : ["Mutation.*"],
});
