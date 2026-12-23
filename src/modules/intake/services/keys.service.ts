import { OptimisticLockError } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import type { CoreMongo, ModuleMongo } from "../../../config/db";
import { exhausted, invalid } from "../../../core/shared/errors";
import { assertInProject, idOrInvalid } from "../../../core/shared/ids";
import { holdingPublishedForm } from "../../forms/public";
import {
  isProjectArchived,
  projectArchived,
  projectNotFound,
} from "../../projects/public";
import { keyNotFound, keyWrongProject } from "../intake.errors";
import type { WidgetKeyDocument } from "../models";
import { allowListOf } from "../rules/origins.rules";
import {
  newIdentitySecret,
  sealIdentitySecret,
} from "../utils/identity-secrets.utils";
import { newPublicKey } from "../utils/token.utils";

export type IntakeMongo = ModuleMongo<"intake">;

// The core database as the viewer: the keys are core documents.
export type KeysCore = Pick<CoreMongo, "db">;

export interface CreateWidgetKeyInput {
  projectId: string;
  label: string;
  allowedOrigins: string[];
  attachmentsEnabled?: boolean | null;
  // A published form of the project; left out or null is the built-in form.
  formId?: string | null;
}

export interface UpdateWidgetKeyInput {
  label?: string | null;
  allowedOrigins?: string[] | null;
  active?: boolean | null;
  attachmentsEnabled?: boolean | null;
  // Left out keeps the form; null goes back to the built-in one.
  formId?: string | null;
}

// The widget keys of one organisation. Every lookup names the organisation, so
// a key of another is a 404 whatever id is given.
export class WidgetKeysService {
  constructor(
    private readonly core: KeysCore,
    private readonly mongo: IntakeMongo,
    private readonly organisationId: string,
  ) {}

  private get organisation(): ObjectId {
    return idOrInvalid(this.organisationId, "organisationId");
  }

  // The key, which must be in `projectId`.
  private async own(id: string, projectId: string): Promise<WidgetKeyDocument> {
    const found = await this.core.db.widgetKeys.findFirst({
      _id: idOrInvalid(id, "id"),
      organisationId: this.organisation,
      revokedAt: null,
    });
    if (!found) throw keyNotFound();
    assertInProject(found.projectId, projectId, keyWrongProject);
    return found;
  }

  // The key, to be changed: refused (409) in an archived project, where a key
  // may only be read and revoked.
  private async ownWritable(
    id: string,
    projectId: string,
  ): Promise<WidgetKeyDocument> {
    const found = await this.own(id, projectId);
    await this.assertOpen(found.projectId);
    return found;
  }

  private async assertOpen(projectId: ObjectId): Promise<void> {
    if (await isProjectArchived(this.mongo, projectId)) throw projectArchived();
  }

  async list(projectId: string): Promise<WidgetKeyDocument[]> {
    const project = idOrInvalid(projectId, "projectId");
    if (!(await this.mongo.db.projects.exists({ _id: project }))) {
      throw projectNotFound();
    }
    return this.core.db.widgetKeys.findMany({
      filter: {
        organisationId: this.organisation,
        projectId: project,
        revokedAt: null,
      },
      sort: { _id: 1 },
    });
  }

  async create(input: CreateWidgetKeyInput): Promise<WidgetKeyDocument> {
    const project = idOrInvalid(input.projectId, "projectId");
    if (!(await this.mongo.db.projects.exists({ _id: project }))) {
      throw projectNotFound();
    }
    await this.assertOpen(project);
    const label = input.label.trim();
    if (!label) {
      throw invalid([{ path: "label", code: "validation.errors.required" }]);
    }
    const allowedOrigins = allowListOf(input.allowedOrigins);
    return this.holdingForm(project, input.formId, (formId) =>
      this.core.db.widgetKeys.create({
        organisationId: this.organisation,
        projectId: project,
        publicKey: newPublicKey(),
        label,
        allowedOrigins,
        formId: formId ?? null,
        active: true,
        attachmentsEnabled: input.attachmentsEnabled ?? true,
        revokedAt: null,
        lastUsedAt: null,
      }),
    );
  }

  // `write` with the form a key is to show: `undefined` (left as it is), null
  // (the built-in form) or a form's id, held published while the key is written.
  private holdingForm<T>(
    projectId: ObjectId,
    formId: string | null | undefined,
    write: (formId: ObjectId | null | undefined) => Promise<T>,
  ): Promise<T> {
    if (!formId) return write(formId === null ? null : undefined);
    const form = idOrInvalid(formId, "formId");
    return holdingPublishedForm(this.mongo as never, projectId, form, () =>
      write(form),
    );
  }

  async update(
    id: string,
    input: UpdateWidgetKeyInput,
    projectId: string,
  ): Promise<WidgetKeyDocument> {
    for (const field of [
      "label",
      "allowedOrigins",
      "active",
      "attachmentsEnabled",
    ] as const) {
      if (input[field] === null) {
        throw invalid([{ path: field, code: "validation.errors.required" }]);
      }
    }
    const label = input.label?.trim();
    if (label === "") {
      throw invalid([{ path: "label", code: "validation.errors.required" }]);
    }
    const current = await this.ownWritable(id, projectId);
    const changes = {
      ...(label && { label }),
      ...(input.allowedOrigins && {
        allowedOrigins: allowListOf(input.allowedOrigins),
      }),
      ...(input.active !== undefined &&
        input.active !== null && { active: input.active }),
      ...(input.attachmentsEnabled !== undefined &&
        input.attachmentsEnabled !== null && {
          attachmentsEnabled: input.attachmentsEnabled,
        }),
    };
    try {
      return await this.holdingForm(current.projectId, input.formId, (formId) =>
        this.core.db.widgetKeys.update(current._id, {
          ...changes,
          ...(formId !== undefined && { formId }),
          version: current.version,
        }),
      );
    } catch (error) {
      if (error instanceof OptimisticLockError) throw exhausted();
      throw error;
    }
  }

  // A new value for the same key: the old one is unknown from then on.
  async rotate(id: string, projectId: string): Promise<WidgetKeyDocument> {
    const current = await this.ownWritable(id, projectId);
    try {
      return await this.core.db.widgetKeys.update(current._id, {
        publicKey: newPublicKey(),
        version: current.version,
      });
    } catch (error) {
      if (error instanceof OptimisticLockError) throw exhausted();
      throw error;
    }
  }

  // A new identity secret for the key: answered once, in the clear, here; only
  // its sealed form is stored. The old secret opens nothing from then on, so
  // every token signed with it is refused at once.
  async generateIdentitySecret(
    id: string,
    projectId: string,
  ): Promise<{ key: WidgetKeyDocument; secret: string }> {
    const current = await this.ownWritable(id, projectId);
    const secret = newIdentitySecret();
    try {
      const key = await this.core.db.widgetKeys.update(current._id, {
        identitySecret: sealIdentitySecret(secret, current.id),
        identitySecretSetAt: new Date(),
        version: current.version,
      });
      return { key, secret };
    } catch (error) {
      if (error instanceof OptimisticLockError) throw exhausted();
      throw error;
    }
  }

  async revoke(id: string, projectId: string): Promise<string> {
    const current = await this.own(id, projectId);
    await this.core.db.widgetKeys.update(current._id, {
      revokedAt: new Date(),
      active: false,
    });
    return current.id;
  }
}
