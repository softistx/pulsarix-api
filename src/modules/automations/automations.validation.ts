import { ObjectId } from "mongodb";
import type {
  AutomationActionInput,
  AutomationConditionInput,
  AutomationTriggerInput,
} from "@/generated/graphql/resolvers";
import type { ModuleMongo } from "../../config/db";
import { OBJECT_ID } from "../../core/shared/ids";
import { parsedValue, type ValueInput } from "../fields/public";
import type { Action, Condition, Trigger } from "./automations.model";
import { WATCHED_FIELDS } from "./automations.rules";

export type AutomationsMongo = ModuleMongo<"automations">;

export type IsMember = (accountId: string) => Promise<boolean>;

const MAX_DUE_DAYS = 3650;

// Checks a rule's parts (or a transition's effects) against its project as they
// are saved: every id must be of the project (or, for a member, of the
// organisation). `refused` makes the error of the refused path. Ids are stored
// lower-case.
export class RuleParts {
  constructor(
    private readonly mongo: AutomationsMongo,
    private readonly isMember: IsMember,
    private readonly projectId: ObjectId,
    private readonly refused: (path: string) => Error,
  ) {}

  async trigger(input: AutomationTriggerInput): Promise<Trigger> {
    const none = { fromStatusId: null, toStatusId: null, field: null };
    for (const kind of [
      "dueDatePassed",
      "sprintStarted",
      "sprintClosed",
    ] as const) {
      if (input[kind]) return { ...none, kind };
    }
    if (input.issueCreated) return { ...none, kind: "issueCreated" };
    if (input.statusChanged) {
      const { fromStatusId, toStatusId } = input.statusChanged;
      return {
        ...none,
        kind: "statusChanged",
        fromStatusId: fromStatusId
          ? await this.status(
              fromStatusId,
              "trigger.statusChanged.fromStatusId",
            )
          : null,
        toStatusId: toStatusId
          ? await this.status(toStatusId, "trigger.statusChanged.toStatusId")
          : null,
      };
    }
    if (input.fieldChanged) {
      const { field } = input.fieldChanged;
      const path = "trigger.fieldChanged.field";
      if (field.startsWith("fields.")) {
        const custom = await this.customField(field.slice(7), path);
        return { ...none, kind: "fieldChanged", field: `fields.${custom.id}` };
      }
      if (!WATCHED_FIELDS.includes(field)) throw this.refused(path);
      return { ...none, kind: "fieldChanged", field };
    }
    throw this.refused("trigger");
  }

  async conditions(
    inputs: readonly AutomationConditionInput[],
  ): Promise<Condition[]> {
    const stored: Condition[] = [];
    for (const [i, input] of inputs.entries()) {
      const kind = input.type ? "type" : input.priority ? "priority" : "label";
      const given = input.type ?? input.priority ?? input.label;
      const path = `conditions.${i}`;
      if (!given) throw this.refused(path);
      if (given.operator !== "anyOf" && given.values.length !== 1) {
        throw this.refused(`${path}.${kind}.values`);
      }
      const values =
        kind === "label"
          ? await this.labels(given.values, `${path}.label.values`)
          : [...new Set<string>(given.values)];
      stored.push({ kind, operator: given.operator, values });
    }
    return stored;
  }

  async actions(
    inputs: readonly AutomationActionInput[],
    base = "actions",
  ): Promise<Action[]> {
    const stored: Action[] = [];
    for (const [i, input] of inputs.entries()) {
      stored.push(await this.action(input, `${base}.${i}`));
    }
    return stored;
  }

  private async action(
    input: AutomationActionInput,
    path: string,
  ): Promise<Action> {
    const empty = {
      memberId: null,
      priority: null,
      dueInDays: null,
      addLabelIds: null,
      removeLabelIds: null,
      custom: null,
      customKind: null,
      statusId: null,
      body: null,
      memberIds: null,
    };
    if (input.assign) {
      const { memberId } = input.assign;
      return {
        ...empty,
        kind: "assign",
        memberId: memberId
          ? await this.member(memberId, `${path}.assign.memberId`)
          : null,
      };
    }
    if (input.move) {
      return {
        ...empty,
        kind: "move",
        statusId: await this.status(
          input.move.statusId,
          `${path}.move.statusId`,
        ),
      };
    }
    if (input.comment) {
      const body = input.comment.body.trim();
      if (!body) throw this.refused(`${path}.comment.body`);
      return { ...empty, kind: "comment", body };
    }
    if (input.notify) {
      const memberIds: string[] = [];
      for (const [j, id] of input.notify.memberIds.entries()) {
        memberIds.push(await this.member(id, `${path}.notify.memberIds.${j}`));
      }
      return { ...empty, kind: "notify", memberIds: [...new Set(memberIds)] };
    }
    if (input.setField) {
      return {
        ...empty,
        kind: "setField",
        ...(await this.setField(input.setField, `${path}.setField`)),
      };
    }
    throw this.refused(path);
  }

  private async setField(
    input: NonNullable<AutomationActionInput["setField"]>,
    path: string,
  ): Promise<Partial<Action>> {
    if (input.priority) return { priority: input.priority };
    if (input.dueInDays !== null && input.dueInDays !== undefined) {
      const days = input.dueInDays;
      if (days < 0 || days > MAX_DUE_DAYS) {
        throw this.refused(`${path}.dueInDays`);
      }
      return { dueInDays: days };
    }
    for (const member of ["addLabelIds", "removeLabelIds"] as const) {
      const given = input[member];
      if (!given) continue;
      if (given.length === 0) throw this.refused(`${path}.${member}`);
      return { [member]: await this.labels(given, `${path}.${member}`) };
    }
    if (input.custom) {
      const { fieldId, value } = input.custom;
      const field = await this.customField(fieldId, `${path}.custom.fieldId`);
      const parsed = parsedValue(field, value as ValueInput);
      const valuePath = `${path}.custom.value`;
      if ("problem" in parsed) throw this.refused(valuePath);
      if (field.kind === "person" && parsed.value) {
        await this.member(String(parsed.value), valuePath);
      }
      const member = field.kind.endsWith("Choice")
        ? "optionIds"
        : field.kind === "person"
          ? "personId"
          : field.kind;
      return {
        customKind: field.kind,
        custom: {
          fieldId: field.id,
          value: parsed.value === null ? null : { [member]: parsed.value },
        },
      };
    }
    throw this.refused(path);
  }

  private async status(given: string, path: string): Promise<string> {
    const found = OBJECT_ID.test(given)
      ? await this.mongo.db.statuses.findById(new ObjectId(given))
      : undefined;
    if (!found?.projectId.equals(this.projectId)) throw this.refused(path);
    return found.id;
  }

  private async member(given: string, path: string): Promise<string> {
    if (!(await this.isMember(given))) throw this.refused(path);
    return given;
  }

  private async labels(
    given: readonly string[],
    path: string,
  ): Promise<string[]> {
    const known = await this.mongo.db.labels.findMany({
      filter: { projectId: this.projectId },
    });
    const ids = new Set(known.map((label) => label.id));
    const wanted = [...new Set(given.map((id) => id.toLowerCase()))];
    if (wanted.some((id) => !ids.has(id))) throw this.refused(path);
    return wanted;
  }

  private async customField(given: string, path: string) {
    const found = OBJECT_ID.test(given)
      ? await this.mongo.db.customFields.findById(new ObjectId(given))
      : undefined;
    if (!found?.projectId.equals(this.projectId) || found.archivedAt) {
      throw this.refused(path);
    }
    return found;
  }
}
