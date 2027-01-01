import { ConflictError } from "@softistx/mongo";
import { invalid, required } from "../../../core/shared/errors";
import { locked } from "../../../core/shared/locked";
import { type FormsMongo, publishedForm } from "../../forms/public";
import {
  signatureRequired,
  templateStale,
  tooManyTemplates,
} from "../documents.errors";
import { type FromFormInput, generatedDocument } from "../documents.from-form";
import type { DocumentsMongo } from "../documents.mongo";
import {
  frozenFiles,
  importedFile,
  storedTemplate,
  writableTemplate,
} from "../documents.reads";
import { removeFile, writeFile } from "../documents.store";
import {
  draftIssues,
  type FieldInput,
  hasSignature,
  MAX_TEMPLATES,
  publicationIssues,
  shapedField,
} from "../rules";

export interface TemplateChanges {
  name?: string | null | undefined;
  fields?: readonly FieldInput[] | null | undefined;
  version?: number | null | undefined;
}

// One organisation's document templates and their published versions.
export class DocumentsService {
  constructor(
    private readonly mongo: DocumentsMongo,
    private readonly organisationId: string,
  ) {}

  get(id: string) {
    return storedTemplate(this.mongo, id);
  }

  list(includeArchived: boolean) {
    return this.mongo.db.documentTemplates.findMany({
      filter: includeArchived ? {} : { archivedAt: null },
      sort: { name: 1, _id: 1 },
    });
  }

  async create(input: { name: string; sourceKey: string }) {
    const count = await this.mongo.db.documentTemplates.count({});
    if (count >= MAX_TEMPLATES) throw tooManyTemplates();
    const { pageCount } = await importedFile(
      this.organisationId,
      input.sourceKey,
    );
    return this.mongo.db.documentTemplates.create({
      name: input.name,
      sourceKey: input.sourceKey,
      pageCount,
    });
  }

  // A template written from a form as last published: its PDF, its fields and
  // a signature. The file is removed when the record cannot be made.
  async createFromForm(forms: FormsMongo, input: FromFormInput) {
    const count = await this.mongo.db.documentTemplates.count({});
    if (count >= MAX_TEMPLATES) throw tooManyTemplates();
    const form = await publishedForm(forms, input.formId);
    const document = await generatedDocument(form, input);
    const { bytes, fields, name, skipped, conditional, conditionalBlocks } =
      document;
    const sourceKey = await writeFile(this.organisationId, bytes);
    try {
      const { pageCount } = await importedFile(this.organisationId, sourceKey);
      const template = await this.mongo.db.documentTemplates.create({
        name,
        sourceKey,
        pageCount,
        fields,
      });
      return { template, skipped, conditional, conditionalBlocks };
    } catch (error) {
      await removeFile(this.organisationId, sourceKey);
      throw error;
    }
  }

  // A name or fields left out stay; the fields are saved whole.
  update(id: string, changes: TemplateChanges) {
    const { version } = changes;
    const missing = required(changes, ["name", "fields"]);
    if (missing.length > 0) throw invalid(missing);
    return locked(
      typeof version === "number",
      async () => {
        const found = await writableTemplate(this.mongo, id, version);
        const fields = changes.fields?.map(shapedField);
        const issues = fields ? draftIssues(fields, found.pageCount) : [];
        if (issues.length > 0) throw invalid(issues);
        return this.mongo.db.documentTemplates.update(found._id, {
          ...(typeof changes.name === "string" && { name: changes.name }),
          ...(fields && { fields }),
          version: found.version,
        });
      },
      { stale: templateStale },
    );
  }

  // Freezes the draft: a new version with the source's fingerprint and the
  // fillable PDF. Versions are never written again.
  publish(id: string, by: string, version?: number | null) {
    return locked(
      typeof version === "number",
      async () => {
        const found = await writableTemplate(this.mongo, id, version);
        const issues = [
          ...draftIssues(found.fields, found.pageCount),
          ...publicationIssues(found.fields),
        ];
        if (issues.length > 0) throw invalid(issues);
        if (!hasSignature(found.fields)) throw signatureRequired();
        const { sourceSha256, fillable } = await frozenFiles(
          this.organisationId,
          found,
        );
        const fillableKey = await writeFile(this.organisationId, fillable);
        try {
          return await this.mongo.transaction(async (tx) => {
            const before = await tx.db.documentTemplateVersions.count({
              templateId: found._id,
            });
            const publishedAt = new Date();
            const published = await tx.db.documentTemplateVersions.create({
              templateId: found._id,
              number: before + 1,
              sourceKey: found.sourceKey,
              sourceSha256,
              pageCount: found.pageCount,
              fields: found.fields,
              fillableKey,
              publishedAt,
              publishedBy: by,
            });
            return tx.db.documentTemplates.update(found._id, {
              publishedVersionId: published._id,
              publishedAt,
              version: found.version,
            });
          });
        } catch (error) {
          await removeFile(this.organisationId, fillableKey);
          throw error;
        }
      },
      { stale: templateStale, lost: [ConflictError] },
    );
  }

  // A template is archived, never deleted: what was made from it names it.
  async archive(id: string) {
    const found = await storedTemplate(this.mongo, id);
    if (found.archivedAt) return found;
    return this.mongo.db.documentTemplates.update(found._id, {
      archivedAt: new Date(),
    });
  }

  async restore(id: string) {
    const found = await storedTemplate(this.mongo, id);
    if (!found.archivedAt) return found;
    return this.mongo.db.documentTemplates.update(found._id, {
      archivedAt: null,
    });
  }
}
