import { ConflictError, toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../config/db";
import { exhausted, invalid } from "../../core/shared/errors";
import { idOrInvalid, wantedProject } from "../../core/shared/ids";
import { retryWriteConflicts } from "../../core/shared/locked";
import type { IsMember } from "../automations/public";
import { lockWritableProject, type TemplateType } from "../projects/public";
import { workflowInvalid, workflowStale } from "./workflow.errors";
import type { WorkflowDocument, WorkflowRunDocument } from "./workflow.model";
import { keptTransitions, refusedField, type Wanted } from "./workflow.rules";
import { TransitionParts } from "./workflow.validation";

export type WorkflowMongo = ModuleMongo<"workflow">;

export type Permission = "project:read" | "project:manage";

export interface SetWorkflowInput extends Wanted {
  version?: number | null;
}

export interface WorkflowRunPage {
  nodes: WorkflowRunDocument[];
  endCursor: string | null;
  hasNextPage: boolean;
}

const MAX_PAGE = 100;

// The workflows of the organisation's projects. Every write is serialised on
// the project's lock, which the issues' writes take too: a move never passes
// against a workflow that is being changed.
export class WorkflowService {
  constructor(
    private readonly mongo: WorkflowMongo,
    private readonly isMember: IsMember,
  ) {}

  // A project's finished runs, newest first.
  async runs(
    projectId: string,
    first: number | null | undefined,
    after?: string | null,
  ): Promise<WorkflowRunPage> {
    const limit = first ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
      throw invalid([
        { path: "first", code: "validation.errors.out-of-range" },
      ]);
    }
    const project = wantedProject(projectId);
    const cursor = after ? idOrInvalid(after, "after") : null;
    const found = await this.mongo.db.workflowRuns.findMany({
      filter: {
        projectId: project,
        outcome: { $ne: null },
        ...(cursor && { _id: { $lt: cursor } }),
      },
      sort: { _id: -1 },
      limit: limit + 1,
    });
    const nodes = found.slice(0, limit);
    const hasNextPage = found.length > limit;
    return {
      nodes,
      endCursor: hasNextPage ? (nodes.at(-1)?.id ?? null) : null,
      hasNextPage,
    };
  }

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
      const parts = new TransitionParts(tx, this.isMember, project);
      const rules = await parts.of(input.transitions ?? []);
      const next = {
        statusIds: type
          ? (input.statusIds ?? []).map((id) => toObjectId(id))
          : [],
        transitions: keptTransitions(input, current?.transitions ?? [], rules),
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
          await lockWritableProject(tx, projectId);
          return work(tx);
        }),
      exhausted,
      { beaten: (error) => error instanceof ConflictError },
    );
  }
}
