import { type Module, resolveModules } from "@softistx/alxia-modules";
import type { Resolvers } from "@softistx/graxia";
import { access } from "../core/access/module";
import { accountsModule } from "../core/accounts/module";
import { invitationsModule } from "../core/invitations/module";
import { languagesModule } from "../core/languages/module";
import { membersModule } from "../core/members/module";
import { organisationsModule } from "../core/organisations/module";
import { platformModule } from "../core/platform/module";
import { system } from "../core/system/module";
import { translationsModule } from "../core/translations/module";
import type { Context } from "../http/context";
import { activityModule } from "./activity/module";
import { attachmentsModule } from "./attachments/module";
import { automationsModule } from "./automations/module";
import { commentsModule } from "./comments/module";
import { dashboardModule } from "./dashboard/module";
import { documentsModule } from "./documents/module";
import { fieldsModule } from "./fields/module";
import { formsModule } from "./forms/module";
import { refreshingForms } from "./forms/public";
import { glossaryModule } from "./glossary/module";
import { intakeModule } from "./intake/module";
import { issuesModule } from "./issues/module";
import { linksModule } from "./links/module";
import { notificationsModule } from "./notifications/module";
import { projectsModule } from "./projects/module";
import { searchModule } from "./search/module";
import { sprintsModule } from "./sprints/module";
import { timeTrackingModule } from "./time-tracking/module";
import { workflowModule } from "./workflow/module";

// THE list of modules: adding one is one line here. Dependency order is
// computed (`resolveModules`), not written.
const registered = [
  system,
  access,
  languagesModule,
  translationsModule,
  accountsModule,
  organisationsModule,
  membersModule,
  invitationsModule,
  platformModule,
  projectsModule,
  fieldsModule(refreshingForms),
  glossaryModule,
  formsModule,
  issuesModule,
  linksModule,
  commentsModule,
  attachmentsModule,
  documentsModule,
  activityModule,
  notificationsModule,
  searchModule,
  dashboardModule,
  intakeModule,
  timeTrackingModule,
  sprintsModule,
  automationsModule,
  workflowModule,
] as const;

export const modules: readonly Module[] = resolveModules(registered);

// The registered manifests with their own types, for the typed handles of the
// databases (`CollectionsOf`, `ModuleHandle`; src/config/db.ts).
declare module "@softistx/alxia-modules" {
  interface Register {
    modules: typeof registered;
    resolvers: Resolvers<Context>;
  }
}
