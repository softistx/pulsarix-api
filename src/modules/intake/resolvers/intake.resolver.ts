import type { Resolvers } from "@/generated/graphql/resolvers";
import { env } from "../../../config/env";
import { requirePermission } from "../../../core/access";
import { dataLoaders } from "../../data-loaders";
import { aliasedMappings, linkedMappings } from "../../forms/public";
import { projectNotFound } from "../../projects/public";
import { serverTicketSecret } from "../intake.secret";
import { suggestionsOf } from "../rules/suggestions.rules";
import {
  countRequests,
  eventsOf,
  listRequests,
  releasedFilesOfIssue,
  replyToClientRequest,
  requestById,
  requestTabs,
  teamThread,
  typingSignals,
} from "../services";
import { attachmentsOn } from "../utils/attachments.utils";
import {
  fileDownloadUrl,
  filePreviewUrl,
  fileUrl,
} from "../utils/file-urls.utils";
import { keysOf, reportsOf, triageOf } from "./intake.resolver-support";

export const intakeResolvers: Resolvers = {
  Query: {
    widgetKeys: async (_, { projectId }, ctx) =>
      (await keysOf(ctx)).list(projectId),
    organisationWidgetKeys: async (_, __, ctx) => (await keysOf(ctx)).listAll(),
    clientReports: async (_, args, ctx) =>
      listRequests((await triageOf(ctx)).mongo, args),
    clientReportCounts: async (_, { projectId, ...scope }, ctx) =>
      countRequests((await triageOf(ctx)).mongo, projectId, scope),
    clientReportTabs: async (_, { projectId }, ctx) =>
      requestTabs((await triageOf(ctx)).mongo, projectId),
    clientReport: async (_, { id }, ctx) =>
      requestById((await triageOf(ctx)).mongo, id),
    issueClientReportFiles: async (_, { issueId }, ctx) => {
      const { mongo } = await requirePermission(ctx, "attachment:read");
      return releasedFilesOfIssue(mongo, issueId);
    },
  },
  Mutation: {
    createWidgetKey: async (_, { input }, ctx) =>
      (await keysOf(ctx, true)).create(input),
    updateWidgetKey: async (_, { id, input, projectId }, ctx) =>
      (await keysOf(ctx)).update(id, input, projectId),
    rotateWidgetKey: async (_, { id, projectId }, ctx) =>
      (await keysOf(ctx, true)).rotate(id, projectId),
    generateWidgetIdentitySecret: async (_, { keyId, projectId }, ctx) =>
      (await keysOf(ctx, true)).generateIdentitySecret(keyId, projectId),
    revokeWidgetKey: async (_, { id, projectId }, ctx) =>
      (await keysOf(ctx)).revoke(id, projectId),
    acceptClientReportWithoutIssue: async (_, { id, projectId }, ctx) =>
      (await reportsOf(ctx)).acceptWithoutIssue(id, projectId),
    completeClientReport: async (_, { id, projectId }, ctx) =>
      (await reportsOf(ctx)).complete(id, projectId),
    acceptClientReport: async (_, { id, projectId }, ctx) =>
      (await reportsOf(ctx)).accept(id, projectId),
    declineClientReport: async (_, { id, reason, projectId }, ctx) =>
      (await reportsOf(ctx)).decline(id, reason, projectId),
    declineClientReports: async (_, args, ctx) =>
      (await reportsOf(ctx)).declineMany(args),
    undoClientReportDecision: async (_, { id, projectId }, ctx) =>
      (await reportsOf(ctx)).undo(id, projectId),
    createIssuesFromClientReport: async (_, { id, issues, projectId }, ctx) =>
      (await reportsOf(ctx)).createIssues(id, issues, projectId),
    unlinkClientReport: async (_, { id, issueId, projectId }, ctx) =>
      (await reportsOf(ctx)).unlink(id, issueId, projectId),
    linkClientReport: async (_, { id, issueId, projectId }, ctx) =>
      (await reportsOf(ctx)).link(id, issueId, projectId),
    typingToClientReporter: async (_, { id, projectId }, ctx) => {
      const { mongo, viewerId, organisationName, profiles } =
        await triageOf(ctx);
      return typingSignals.signal(
        mongo,
        {
          viewerId,
          handlers: { profiles, organisation: async () => organisationName },
        },
        id,
        projectId,
      );
    },
    replyToClientReport: async (_, { id, input, projectId }, ctx) => {
      const { mongo, viewerId, organisationId } = await triageOf(ctx);
      return replyToClientRequest(
        mongo,
        { viewerId, organisationId },
        id,
        input.body,
        projectId,
      );
    },
  },
  WidgetKey: {
    projectId: (key) => key.projectId.toHexString(),
    project: async (key, _, ctx) => {
      const id = key.projectId.toHexString();
      const project = await dataLoaders(ctx).forms.project.load(id);
      if (!project) throw projectNotFound();
      return project;
    },
    formIds: (key) => (key.formIds ?? []).map(String),
    forms: async (key, _, ctx) =>
      (await dataLoaders(ctx).intake.keyForms.load(key)).map(
        ({ form, usable }) => ({ id: form.id, name: form.name, usable }),
      ),
    // Keys stored before v2 lack the counters (see attachmentsOn).
    attachmentsEnabled: (key) => attachmentsOn(key),
    uploads: (key) => key.uploads ?? 0,
    identitySecretSetAt: (key) => key.identitySecretSetAt ?? null,
    refusals: (key) =>
      Object.entries(key.refusals ?? {})
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  },
  Form: {
    widgetKeys: (form, _, ctx) =>
      dataLoaders(ctx).intake.formKeys.load(form._id.toHexString()),
  },
  Issue: {
    waitingClients: (issue, _, ctx) =>
      dataLoaders(ctx).intake.waitingClients.load(issue.id),
    clientReports: (issue, _, ctx) =>
      dataLoaders(ctx).intake.issueReports.load(issue.id),
  },
  ClientReport: {
    projectId: (report) => report.projectId.toHexString(),
    issueId: (report) => report.issueId?.toHexString() ?? null,
    issueIds: async (report, _, ctx) =>
      (await dataLoaders(ctx).intake.links.load(report._id.toHexString())).map(
        (issue) => issue.id,
      ),
    issues: (report, _, ctx) =>
      dataLoaders(ctx).intake.links.load(report._id.toHexString()),
    // Reports stored before widget v3 lack these (see declineReasonShown).
    impact: (report) => report.impact ?? null,
    type: (report) => report.type ?? null,
    declineReasonPublic: (report) => report.declineReasonPublic === true,
    linkedAt: (report) => report.linkedAt ?? null,
    clientWaiting: (report) => report.clientWaiting === true,
    // One read of the issues and statuses per batch, whatever the number of
    // reports the field is asked for.
    publicState: (report, _, ctx) =>
      dataLoaders(ctx).intake.publicState.load(report),
    // Quarantined files are the inbox's: the field asks for the permission
    // the report's own queries ask for, whatever parent it comes from.
    files: (report, _, ctx) =>
      dataLoaders(ctx).intake.files.load(report._id.toHexString()),
    thread: async (report, _, ctx) =>
      teamThread((await triageOf(ctx)).mongo, report),
    events: async (report, _, ctx) => {
      const { mongo, organisationName, profiles } = await triageOf(ctx);
      const source = { profiles, organisation: async () => organisationName };
      return eventsOf(mongo, source, report);
    },
    suggestedFieldValues: async (report, _, ctx) => {
      // The team's, whatever parent the report comes from.
      await requirePermission(ctx, "issue:write");
      if (!report.form) return [];
      const { forms, fields } = dataLoaders(ctx);
      const { formId, versionId, answers } = report.form;
      const projectId = report.projectId.toHexString();
      const [links, own, version, form] = await Promise.all([
        forms.everyLinkByProject.load(projectId),
        fields.byProject.load(projectId),
        forms.version.load(String(versionId)),
        forms.form.load(formId),
      ]);
      // An unlinked form still prefills from the requests it brought.
      const link = links.find((one) => one.formId.toHexString() === formId);
      // A pair holds under every id its option had, by what the draft and the
      // version sent remember.
      const explicit = aliasedMappings(
        link?.mappings ?? [],
        form?.draft,
        version?.definition,
      );
      // The questions linked in the version sent fill their field by themselves.
      const linked = version
        ? linkedMappings(version.definition, explicit)
        : [];
      return suggestionsOf(answers, [...explicit, ...linked], own);
    },
    pendingFiles: (report, _, ctx) =>
      dataLoaders(ctx).intake.pending.load(report._id.toHexString()),
  },
  ClientReportForm: {
    processing: async (form, _, ctx) =>
      (await dataLoaders(ctx).forms.form.load(form.formId))?.processing ??
      "ticket",
  },
  ClientReportFile: {
    reportId: (file) => file.reportId.toHexString(),
    url: (file) => fileUrl(file),
    previewUrl: (file) => filePreviewUrl(file),
    // The inbox's permission, whatever parent the file comes from: a link is a
    // read of the file, so it is as guarded as `files` on a report.
    downloadUrl: async (file, { size }, ctx) => {
      const { tenant } = await requirePermission(ctx, "issue:write");
      return fileDownloadUrl(file, size ?? "full", {
        organisationId: tenant._id.toHexString(),
        origin: env.UI_ORIGIN,
        secret: serverTicketSecret(),
      });
    },
  },
};
