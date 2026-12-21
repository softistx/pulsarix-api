import { toObjectId } from "@softistx/mongo";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { labelNotFound, projectNotFound } from "../projects.errors";
import { lockProject } from "../projects.lock";
import type {
  IssueTemplateDocument,
  TemplatePriority,
  TemplateType,
} from "../projects.model";
import type { ProjectsMongo } from "../projects.usage";

export interface IssueTemplateInput {
  description?: string | null;
  priority?: TemplatePriority | null;
  labelIds?: string[] | null;
}

// The templates of a project's issue types: the description, priority and
// labels a new issue takes for each field its creator leaves out.
export class TemplatesService {
  constructor(private readonly mongo: ProjectsMongo) {}

  list(projectId: string): Promise<IssueTemplateDocument[]> {
    return this.mongo.db.issueTemplates.findMany({
      filter: { projectId: toObjectId(projectId) },
      sort: { type: 1 },
    });
  }

  // Sets the template of `type`, whole: a field left out is the empty one.
  async set(
    projectId: string,
    type: TemplateType,
    input: IssueTemplateInput,
  ): Promise<IssueTemplateDocument> {
    const description = input.description ?? "";
    const labelIds = [...new Set(input.labelIds ?? [])];
    const id = toObjectId(projectId);
    const values = {
      description,
      priority: input.priority ?? ("none" as const),
      labelIds: labelIds.map((label) => toObjectId(label)),
    };
    return retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          if (!(await tx.db.projects.exists({ _id: id }))) {
            throw projectNotFound();
          }
          // Serialised with label deletion, which takes the lock too.
          await lockProject(tx, id);
          const found = await tx.db.labels.count({
            projectId: id,
            _id: { $in: values.labelIds },
          });
          if (found !== values.labelIds.length) throw labelNotFound();
          const current = await tx.db.issueTemplates.findFirst({
            projectId: id,
            type,
          });
          return current
            ? tx.db.issueTemplates.update(current._id, values)
            : tx.db.issueTemplates.create({ projectId: id, type, ...values });
        }),
      exhausted,
    );
  }

  // Removes the template of `type`; answers whether there was one.
  async clear(projectId: string, type: TemplateType): Promise<boolean> {
    const id = toObjectId(projectId);
    if (!(await this.mongo.db.projects.exists({ _id: id }))) {
      throw projectNotFound();
    }
    const current = await this.mongo.db.issueTemplates.findFirst({
      projectId: id,
      type,
    });
    if (!current) return false;
    await this.mongo.db.issueTemplates.hardDelete(current._id);
    return true;
  }
}
