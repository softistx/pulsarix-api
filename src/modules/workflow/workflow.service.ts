import { ConflictError, toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../config/db";
import { exhausted } from "../../core/shared/errors";
import { wantedProject } from "../../core/shared/ids";
import { retryWriteConflicts } from "../../core/shared/locked";
import { lockProject, type TemplateType } from "../projects/public";
import { workflowInvalid, workflowStale } from "./workflow.errors";
import type { WorkflowDocument } from "./workflow.model";
import { keptTransitions, refusedField, type Wanted } from "./workflow.rules";

export type WorkflowMongo = ModuleMongo<"workflow">;

export interface SetWorkflowInput extends Wanted {
  version?: number | null;
}

// The workflows of the organisation's projects. Every write is serialised on
// the project's lock, which the issues' writes take too: a move never passes
// against a workflow that is being changed.
export class WorkflowService {
  constructor(private readonly mongo: WorkflowMongo) {}

  set(
    projectId: string,
    type: TemplateType | null,
    input: SetWorkflowInput,
  ): Promise<WorkflowDocument> {
    const project = wantedProject(projectId);
    return this.write(project, async (tx) => {
      const statuses = await tx.db.statuses.findMany({
        filter: { projectId: project },
        sort: { order: 1 },
      });
      const all = statuses.map((status) => status.id);
      const field = refusedField(type, input, all);
      if (field) throw workflowInvalid(field);
      const current = await tx.db.workflows.findFirst({
        projectId: project,
        type,
      });
      const expected = input.version;
      if (typeof expected === "number" && current?.version !== expected) {
        throw workflowStale();
      }
      const next = {
        statusIds: type
          ? (input.statusIds ?? []).map((id) => toObjectId(id))
          : [],
        transitions: keptTransitions(input, current?.transitions ?? []),
      };
      return current
        ? tx.db.workflows.update(current._id, next)
        : tx.db.workflows.create({ projectId: project, type, ...next });
    });
  }

  // False when there was none.
  reset(projectId: string, type: TemplateType | null): Promise<boolean> {
    const project = wantedProject(projectId);
    return this.write(project, async (tx) => {
      const current = await tx.db.workflows.findFirst({
        projectId: project,
        type,
      });
      if (!current) return false;
      await tx.db.workflows.hardDelete(current._id);
      return true;
    });
  }

  private write<T>(
    projectId: ObjectId,
    work: (tx: WorkflowMongo) => Promise<T>,
  ): Promise<T> {
    return retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          await lockProject(tx, projectId);
          return work(tx);
        }),
      exhausted,
      { beaten: (error) => error instanceof ConflictError },
    );
  }
}
