import type { CodegenConfig } from "@graphql-codegen/cli";
import { codegenScalars } from "@softistx/graphql-scalars";

// `bun run generate` writes, from every src/**/*.graphqls and the SDL of
// @softistx/graphql-scalars and @constraint (generated/graphql/):
// - src/generated/graphql/resolvers.ts: the schema's types and `Resolvers`,
//   whose context is the app's own (`Context`, src/http/context.ts). A module maps
//   a type to the document its collection stores with `mappers`.
// - src/generated/graphql/zod.ts: the Zod schemas of the inputs.
const schema = ["src/**/*.graphqls", "generated/graphql/**/*.graphqls"];

const config: CodegenConfig = {
  schema,
  ignoreNoDocuments: true,
  generates: {
    "src/generated/graphql/resolvers.ts": {
      plugins: ["typescript", "typescript-resolvers"],
      config: {
        contextType: "@/http/context#Context",
        scalars: codegenScalars,
        useTypeImports: true,
        useIndexSignature: true,
        enumsAsTypes: true,
        mappers: {
          Viewer: "@/core/auth/viewer#ViewerModel",
          GlossaryTerm:
            "@/modules/glossary/glossary.model#GlossaryTermDocument",
          Organisation:
            "@/core/organisations/organisations.model#OrganisationDocument",
          Member: "@/core/members/members.service#MemberView",
          Operator: "@/core/platform/platform.port#OperatorModel",
          PlatformLogEntry: "@softistx/alxia-operators#LogEntry",
          PlatformLogPage: "@/core/platform/platform.port#PlatformLogPageModel",
          PlatformOrganisation:
            "@/core/organisations/organisations.model#OrganisationDocument",
          Invitation: "@/core/invitations/invitations.issue#InvitationDocument",
          MyOrganisation:
            "@/core/organisations/organisations.model#MyOrganisationView",
          SignInPayload: "@/core/accounts/accounts.utils#SignInResult",
          Session: "@/core/accounts/accounts.utils#SessionPayload",
          Project: "@/modules/projects/projects.model#ProjectDocument",
          Status: "@/modules/projects/projects.model#StatusDocument",
          Label: "@/modules/projects/projects.model#LabelDocument",
          IssueTemplate:
            "@/modules/projects/projects.model#IssueTemplateDocument",
          CustomField: "@/modules/fields/fields.model#ProjectField",
          GlobalCustomField:
            "@/modules/fields/fields.model#CustomFieldDocument",
          Form: "@/modules/forms/models#FormDocument",
          FormVersion: "@/modules/forms/models#FormVersionDocument",
          FormTranslation:
            "@/modules/forms/rules/translations.rules#Translation",
          FormBlock: "@/modules/forms/models#FormBlockDocument",
          FormDefinition: "@/modules/forms/models#FormDefinitionDocument",
          FormGroup: "@/modules/forms/models#FormGroupDocument",
          FormField: "@/modules/forms/models#FormFieldDocument",
          FormOption: "@/modules/forms/models#FormOptionDocument",
          FormMapping: "@/modules/forms/models#FormMappingView",
          ProjectForm: "@/modules/forms/models#ProjectFormDocument",
          FormChoice: "@/modules/forms/models#FormChoiceDocument",
          LocalizedText: "@/modules/forms/models#LocalizedTextDocument",
          AutomationRule:
            "@/modules/automations/automations.model#AutomationRuleDocument",
          AutomationRun:
            "@/modules/automations/automations.model#AutomationRunDocument",
          AutomationRunConnection:
            "@/modules/automations/automations.service#AutomationRunPage",
          Issue: "@/modules/issues/issues.model#IssueDocument",
          Workflow: "@/modules/workflow/workflow.model#WorkflowDocument",
          WorkflowRun: "@/modules/workflow/workflow.model#WorkflowRunDocument",
          WorkflowRunConnection:
            "@/modules/workflow/workflow.service#WorkflowRunPage",
          Sprint: "@/modules/sprints/sprints.model#SprintDocument",
          IssueConnection: "@/modules/issues/issues.query#IssuePage",
          RoadmapRow:
            "@/modules/issues/services/roadmap.service#RoadmapRowView",
          IssueLink: "@/modules/links/links.utils#IssueLinkView",
          TimeEntry: "@/modules/time-tracking/public#TimeEntryDocument",
          TimeEntryConnection: "@/modules/time-tracking/public#TimeEntryPage",
          TimeSummary: "@/modules/time-tracking/public#TimeSummaryView",
          TimeSummaryRow: "@/modules/time-tracking/public#TimeSummaryRowView",
          TimeGroupedSummary:
            "@/modules/time-tracking/public#TimeGroupedSummaryView",
          TimeGroup: "@/modules/time-tracking/public#TimeGroupView",
          TimeWeek: "@/modules/time-tracking/public#TimeWeekView",
          Timer: "@/modules/time-tracking/public#RunningTimerDocument",
          StoppedTimer: "@/modules/time-tracking/public#StoppedTimerView",
          StartedTimer: "@/modules/time-tracking/public#StartedTimerView",
          Comment: "@/modules/comments/comments.sources#CommentEntry",
          CommentConnection: "@/modules/comments/comments.service#CommentPage",
          DocumentTemplate:
            "@/modules/documents/models#DocumentTemplateDocument",
          DocumentSending: "@/modules/documents/models#DocumentSendingDocument",
          DocumentEvent: "@/modules/documents/models#DocumentEventDocument",
          DocumentTemplateVersion:
            "@/modules/documents/models#DocumentTemplateVersionDocument",
          Attachment:
            "@/modules/attachments/attachments.model#AttachmentDocument",
          Activity: "@/modules/activity/activity.model#ActivityDocument",
          ActivityConnection: "@/modules/activity/services#ActivityPage",
          WidgetKey: "@/modules/intake/models#WidgetKeyDocument",
          ClientReport: "@/modules/intake/models#ClientReportDocument",
          ClientReportFile: "@/modules/intake/models#ClientReportFileDocument",
          ClientReportConnection: "@/modules/intake/intake.types#ReportPage",
          Dashboard: "@/modules/dashboard/services#DashboardParent",
          AcceptInvitationPayload:
            "@/core/invitations/invitations.acceptance#AcceptedInvitation",
        },
      },
    },
    "src/generated/graphql/zod.ts": {
      plugins: ["@softistx/graphql-codegen-zod"],
      config: { scalarSchemas: "@softistx/graphql-scalars" },
    },
  },
};

export default config;
