import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import {
  registerCommentChange,
  registerCommentSource,
} from "../comments/public";
import { registerFormRequests, registerFormUsage } from "../forms/public";
import { registerIssueChange } from "../issues/public";
import intakeTypeDefs from "./graphql/intake.graphqls" with { type: "text" };
import publicLinkTypeDefs from "./graphql/public-link.graphqls" with {
  type: "text",
};
import requestFormTypeDefs from "./graphql/request-form.graphqls" with {
  type: "text",
};
import requestsTeamTypeDefs from "./graphql/requests-team.graphqls" with {
  type: "text",
};
import { clientMessages } from "./intake.comments";
import { formHasRequests, formShownByKey } from "./intake.forms";
import {
  announceIssueChange,
  announcePublicReply,
} from "./intake.live.handlers";
import {
  clientReportFiles,
  clientReportLinks,
  clientReportMessages,
  clientReports,
  widgetKeys,
} from "./models";
import { intakeResolvers } from "./resolvers";
import {
  clearClientWaiting,
  followIssue,
  mailPublicReply,
  mailStateChange,
} from "./services";

// A report follows its issue to its end (services/closing.service.ts).
registerIssueChange(followIssue);
// A public reply clears "the client is waiting" (services/waiting.service.ts), and the
// reporters' messages read as `source: CLIENT` entries of the issue's comments
// (intake.comments.ts).
registerCommentChange(clearClientWaiting);
registerCommentSource(clientMessages);
// The reporters' e-mails (services/notify.service.ts): a public reply or a move of the
// issue schedules one batched e-mail. The reporters' live streams hear the team's replies and issue moves
// (intake.live.handlers.ts).
registerCommentChange(announcePublicReply);
registerIssueChange(announceIssueChange);
registerCommentChange(mailPublicReply);
registerIssueChange(mailStateChange);
// A form a key lists cannot be deleted; one with requests is never deleted
// (intake.forms.ts).
registerFormUsage(formShownByKey);
registerFormRequests(formHasRequests);

// The intake: widget keys with their allowed origins (core database), the
// client reports they bring in (organisation database), the team's inbox with
// accept and decline, and the public side (routes/public-graphql.routes.ts,
// mounted by src/app.ts at /public/graphql, which is not part of /graphql).
export const intakeModule = defineModule({
  name: "intake",
  dependsOn: [
    "access",
    "organisations",
    "projects",
    "issues",
    "fields",
    "forms",
    "comments",
    "activity",
    "attachments",
    "translations",
    "notifications",
    // The signer's operations of /public/graphql.
    "documents",
  ],
  coreCollections: { widgetKeys },
  collections: {
    clientReportFiles,
    clientReportLinks,
    clientReportMessages,
    clientReports,
  },
  typeDefs: [
    intakeTypeDefs,
    requestFormTypeDefs,
    requestsTeamTypeDefs,
    publicLinkTypeDefs,
  ],
  resolvers: intakeResolvers as never,
  // Keys are managed by admins; the inbox is worked with `issue:write`.
  permissions: ["intake:manage"],
  defaultGrants: { admin: ["intake:manage"] },
  codes: defineCodes("intake", [
    "unknown-key",
    "origin-not-allowed",
    "key-disabled",
    "too-many-requests",
    "unavailable",
    "persisted-only",
    "unsupported-media",
    "too-fast",
    "key-not-found",
    "not-found",
    "report-decided",
    "undo-unavailable",
    "link-exists",
    "last-link",
    "issue-other-project",
    "wrong-project",
    "invalid-origin",
    "file-unsupported-type",
    "file-undecodable",
    "file-too-large",
    "file-too-many-pixels",
    "attachments-disabled",
    "too-many-files",
    "files-too-large",
    "ticket-invalid",
    "ticket-expired",
    "ticket-used",
    "download-link-invalid",
    "upload-mismatch",
    "quarantine-full",
    "file-not-found",
    "identity-invalid",
    "request-declined",
    "reopen-expired",
    "not-simple-request",
    "request-has-issues",
    "captcha-refused",
  ]),
});
