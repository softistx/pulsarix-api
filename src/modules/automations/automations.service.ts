import { searchKey } from "@softistx/mongo/search";
import type { ObjectId } from "mongodb";
import type {
  CreateAutomationRuleInput,
  UpdateAutomationRuleInput,
} from "@/generated/graphql/resolvers";
import { exhausted, invalid, required } from "../../core/shared/errors";
import {
  assertInProject,
  idOrInvalid,
  wantedProject,
} from "../../core/shared/ids";
import { retryWriteConflicts } from "../../core/shared/locked";
import { assertProjectWritable } from "../issues/public";
import { projectWrongProject } from "../projects/public";
import {
  invalidRule,
  ruleNameTaken,
  ruleNotFound,
  tooManyRules,
} from "./automations.errors";
import type {
  AutomationRuleDocument,
  AutomationRunDocument,
} from "./automations.model";
import { MAX_RULES, rearms } from "./automations.rules";
import {
  type AutomationsMongo,
  type IsMember,
  RuleParts,
} from "./automations.validation";

const MAX_PAGE = 100;

export interface AutomationRunPage {
  nodes: AutomationRunDocument[];
  endCursor: string | null;
  hasNextPage: boolean;
}

type Write<T> = (
  tx: AutomationsMongo,
  rules: AutomationRuleDocument[],
) => Promise<T>;

const blankName = {
  path: "name",
  code: "validation.errors.required",
} as const;

// The automation rules of the organisation's projects. Every write is
// serialised on the project's lock, which keeps the limit and the names true,
// and an archived project refuses it.
export class AutomationsService {
  constructor(
    private readonly mongo: AutomationsMongo,
    private readonly isMember: IsMember,
  ) {}

  async create(
    input: CreateAutomationRuleInput,
  ): Promise<AutomationRuleDocument> {
    const projectId = wantedProject(input.projectId);
    const name = input.name.trim();
    if (!name) throw invalid([blankName]);
    const parts = this.parts(projectId);
    const rule = {
      projectId,
      name,
      nameKey: searchKey(name),
      enabled: input.enabled ?? true,
      armedAt: new Date(),
      trigger: await parts.trigger(input.trigger),
      conditions: await parts.conditions(input.conditions ?? []),
      actions: await parts.actions(input.actions),
    };
    return this.write(projectId, async (tx, rules) => {
      if (rules.length >= MAX_RULES) throw tooManyRules(MAX_RULES);
      if (rules.some((r) => r.nameKey === rule.nameKey)) {
        throw ruleNameTaken(name);
      }
      return tx.db.automationRules.create(rule);
    });
  }

  async update(
    id: string,
    input: UpdateAutomationRuleInput,
    projectId: string,
  ): Promise<AutomationRuleDocument> {
    const issues = required(input, [
      "name",
      "enabled",
      "trigger",
      "conditions",
      "actions",
    ]);
    const name = input.name?.trim();
    if (name === "") issues.push(blankName);
    if (issues.length > 0) throw invalid(issues);
    const found = await this.owned(id, projectId);
    const parts = this.parts(found.projectId);
    const patch = {
      ...(name && { name, nameKey: searchKey(name) }),
      ...(typeof input.enabled === "boolean" && { enabled: input.enabled }),
      ...(input.trigger && { trigger: await parts.trigger(input.trigger) }),
      ...(input.conditions && {
        conditions: await parts.conditions(input.conditions),
      }),
      ...(input.actions && { actions: await parts.actions(input.actions) }),
    };
    return this.write(found.projectId, async (tx, rules) => {
      const current = rules.find((r) => r.id === found.id);
      if (!current) throw ruleNotFound();
      if (
        patch.nameKey &&
        rules.some((r) => r.id !== found.id && r.nameKey === patch.nameKey)
      ) {
        throw ruleNameTaken(patch.name ?? found.name);
      }
      return tx.db.automationRules.update(found._id, {
        ...patch,
        ...(rearms(current, patch) && { armedAt: new Date() }),
      });
    });
  }

  // Deletes the rule and its runs.
  async delete(id: string, projectId: string): Promise<boolean> {
    const found = await this.owned(id, projectId);
    await this.write(found.projectId, async (tx, rules) => {
      if (!rules.some((r) => r.id === found.id)) throw ruleNotFound();
      await tx.db.automationRuns.hardDeleteMany({ ruleId: found._id });
      await tx.db.automationRules.hardDelete(found._id);
    });
    return true;
  }

  // A rule's finished runs, newest first.
  async runs(
    ruleId: string,
    projectId: string,
    first: number | null | undefined,
    after?: string | null,
  ): Promise<AutomationRunPage> {
    const limit = first ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
      throw invalid([
        { path: "first", code: "validation.errors.out-of-range" },
      ]);
    }
    const rule = await this.owned(ruleId, projectId, "ruleId");
    const cursor = after ? idOrInvalid(after, "after") : null;
    const found = await this.mongo.db.automationRuns.findMany({
      filter: {
        ruleId: rule._id,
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

  private parts(projectId: ObjectId) {
    return new RuleParts(this.mongo, this.isMember, projectId, invalidRule);
  }

  private async owned(id: string, projectId: string, path = "id") {
    const found = await this.mongo.db.automationRules.findById(
      idOrInvalid(id, path),
    );
    if (!found) throw ruleNotFound();
    assertInProject(found.projectId, projectId, projectWrongProject);
    return found;
  }

  private write<T>(projectId: ObjectId, work: Write<T>) {
    return retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          await assertProjectWritable(tx as never, projectId, { lock: true });
          const rules = await tx.db.automationRules.findMany({
            filter: { projectId },
          });
          return work(tx as AutomationsMongo, rules);
        }),
      exhausted,
    );
  }
}
