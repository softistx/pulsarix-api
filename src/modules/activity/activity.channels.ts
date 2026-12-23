import { defineChannel } from "@softistx/redis";
import { z } from "zod";
import { activityVerb } from "./activity.model";

// The live topics of plan §9. Redis pub/sub carries them across API instances;
// each channel is read by key, `<organisation id>:<id>`, so a subscriber hears
// one organisation's project, issue or member and nothing else. A message is
// fire-and-forget: a client that missed one refetches (the event names the
// activity row that was written). With Redis unreachable the publishing
// process still reaches its own subscribers (`fallback: 'local'`).

// What happened to an issue, for the board and for the issue's own page.
const issueEvent = z.object({
  organisationId: z.string(),
  activityId: z.string(),
  verb: activityVerb,
  projectId: z.string(),
  issueId: z.string(),
  issueKey: z.string(),
  actorId: z.string(),
  // The fields the change touched, and where the issue now stands.
  fields: z.array(z.string()),
  statusId: z.string().nullable(),
  rank: z.string().nullable(),
  parentId: z.string().nullable(),
  previousParentId: z.string().nullable(),
  at: z.string(),
});
export type IssueEventPayload = z.infer<typeof issueEvent>;

// `project.board`: issue created, updated, moved, deleted.
export const projectBoard = defineChannel({
  name: "project.board",
  schema: issueEvent,
  key: (event) => `${event.organisationId}:${event.projectId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `issue.changed`: field changes and comments of one issue.
export const issueChanged = defineChannel({
  name: "issue.changed",
  schema: issueEvent,
  key: (event) => `${event.organisationId}:${event.issueId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `member.notifications`: a new notification and the unread count (published
// by the notifications slice).
export const notificationReceived = defineChannel({
  name: "member.notifications",
  schema: z.object({
    organisationId: z.string(),
    memberId: z.string(),
    notificationId: z.string(),
    kind: z.string(),
    unreadCount: z.number().int().min(0),
  }),
  key: (event) => `${event.organisationId}:${event.memberId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `member.notifications.read`: the viewer read notices, for their other tabs.
export const notificationsRead = defineChannel({
  name: "member.notifications.read",
  schema: z.object({
    organisationId: z.string(),
    memberId: z.string(),
    unreadCount: z.number().int().min(0),
  }),
  key: (event) => `${event.organisationId}:${event.memberId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `project.intake.file`: a file of a client report was stored (A12).
export const clientReportFileReceived = defineChannel({
  name: "project.intake.file",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    reportId: z.string(),
    fileId: z.string(),
    role: z.enum(["screenshot", "file"]),
    at: z.string(),
  }),
  key: (event) => `${event.organisationId}:${event.projectId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `project.intake.message`: a reporter wrote in the thread of a request (A16).
export const clientReportMessageReceived = defineChannel({
  name: "project.intake.message",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    reportId: z.string(),
    messageId: z.string(),
    at: z.string(),
  }),
  key: (event) => `${event.organisationId}:${event.projectId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `project.intake`: a new client report (published by the intake slice).
export const clientReportReceived = defineChannel({
  name: "project.intake",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    reportId: z.string(),
    title: z.string(),
    at: z.string(),
  }),
  key: (event) => `${event.organisationId}:${event.projectId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `reporter.request`: a request of an identified reporter changed (a public
// reply, a state change, a decision, their own mark from another tab). Keyed by
// the key and the reporter, so a stream hears its own reporter's requests and
// nobody else's; it names the report only, the stream reads the rest (A17).
export const reporterRequestChanged = defineChannel({
  name: "reporter.request",
  schema: z.object({
    organisationId: z.string(),
    keyId: z.string(),
    reporterKey: z.string(),
    reportId: z.string(),
    at: z.string(),
  }),
  key: (event) => `${event.keyId}:${event.reporterKey}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `organisation.requests`: something changed on a client request of the
// organisation, whatever its project (A25): a new request, a message of its
// reporter, a state change (a decision, a link, a reply of the team, its
// issues settling). It names the request and nothing else; the stream's
// reader refetches. Keyed by the organisation, so the guard of the stream
// (`issue:write`) is what limits who hears it.
export const requestsChanged = defineChannel({
  name: "organisation.requests",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    reportId: z.string(),
    kind: z.enum(["new", "message", "state"]),
    at: z.string(),
  }),
  key: (event) => event.organisationId,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `reporter.typing`: a member is writing to a reporter's request. Keyed like
// `reporter.request`, so a stream hears its own reporter's requests only. It
// carries the typist as the reporter may know them (first name and picture,
// as a request's handler is told), never an account id or a last name. The
// signal is worth 3 seconds: the widget lets it lapse (`TYPING_MS`).
export const reporterTyping = defineChannel({
  name: "reporter.typing",
  schema: z.object({
    keyId: z.string(),
    reporterKey: z.string(),
    reportId: z.string(),
    typist: z.object({
      name: z.string(),
      avatarUrl: z.string().nullable(),
      isOrganisation: z.boolean(),
    }),
    at: z.string(),
  }),
  key: (event) => `${event.keyId}:${event.reporterKey}`,
  fallback: "local",
  onNoLocalReader: "drop",
});

// `project.forms.translations`: automatic translations of a form were stored,
// or stopped at the cap (published by the forms worker). It names the form; the
// reader refetches it.
export const formTranslationsChanged = defineChannel({
  name: "project.forms.translations",
  schema: z.object({
    organisationId: z.string(),
    projectId: z.string(),
    formId: z.string(),
    at: z.string(),
  }),
  key: (event) => `${event.organisationId}:${event.projectId}`,
  fallback: "local",
  onNoLocalReader: "drop",
});
