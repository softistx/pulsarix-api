import { ObjectId as Id, type ObjectId } from "mongodb";
import { idOrInvalid, wantedProject } from "../../../core/shared/ids";
import {
  activeLink,
  type FormsMongo,
  formNotLinked,
  writingLinks,
} from "../../forms/public";
import type { WidgetKeyDocument } from "../models";
import {
  type FormPublicLinkView,
  formPublicLinkOf,
} from "../utils/public-link.utils";
import { newLinkKey } from "../utils/token.utils";
import type { KeysCore } from "./keys.service";

// The team's side of a form's public link (issue #454), kept beside the widget
// keys in the core database. Writes run under the project's links lock, and the
// `widgetKeys_linkUnique` index holds "one live link per project and form".
export class FormLinksService {
  constructor(
    private readonly core: KeysCore,
    private readonly mongo: FormsMongo,
    private readonly organisationId: string,
  ) {}

  // Creates the link, or turns it on or off; its address stays.
  set(
    projectId: string,
    formId: string,
    active: boolean,
  ): Promise<FormPublicLinkView> {
    return this.writing(projectId, formId, async (project, form) => {
      const found = await this.live(project, form);
      if (!found) return this.create(project, form, active);
      if (found.active === active) return formPublicLinkOf(found);
      return formPublicLinkOf(
        await this.core.db.widgetKeys.update(found._id, { active }),
      );
    });
  }

  // Revokes the address and gives a new one, on or off as the old one was.
  renew(projectId: string, formId: string): Promise<FormPublicLinkView> {
    return this.writing(projectId, formId, async (project, form) => {
      const found = await this.live(project, form);
      if (found) {
        await this.core.db.widgetKeys.update(found._id, {
          revokedAt: new Date(),
        });
      }
      return this.create(project, form, found?.active ?? true);
    });
  }

  private live(projectId: ObjectId, formId: ObjectId) {
    return this.core.db.widgetKeys.findFirst({
      organisationId: new Id(this.organisationId),
      projectId,
      formIds: formId,
      kind: "link",
      revokedAt: null,
    });
  }

  private async create(projectId: ObjectId, formId: ObjectId, active: boolean) {
    const link: WidgetKeyDocument = await this.core.db.widgetKeys.create({
      organisationId: new Id(this.organisationId),
      projectId,
      kind: "link",
      publicKey: newLinkKey(),
      label: "public link",
      allowedOrigins: [],
      formIds: [formId],
      active,
      attachmentsEnabled: true,
      revokedAt: null,
      lastUsedAt: null,
    });
    return formPublicLinkOf(link);
  }

  private writing<T>(
    projectId: string,
    formId: string,
    work: (project: ObjectId, form: ObjectId) => Promise<T>,
  ): Promise<T> {
    const project = wantedProject(projectId);
    const form = new Id(idOrInvalid(formId, "formId"));
    return writingLinks(this.mongo, project, async (tx) => {
      if (!(await activeLink(tx, project, form))) throw formNotLinked();
      return work(project, form);
    });
  }
}
