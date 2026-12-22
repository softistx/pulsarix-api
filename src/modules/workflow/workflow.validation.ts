import { ObjectId } from "mongodb";
import type { WorkflowConditionInput } from "@/generated/graphql/resolvers";
import { OBJECT_ID } from "../../core/shared/ids";
import {
  type AutomationsMongo,
  type IsMember,
  RuleParts,
} from "../automations/public";
import { CUSTOM_FIELD, isBuiltInField } from "./workflow.conditions.rules";
import { workflowInvalid } from "./workflow.errors";
import type { ConditionDocument } from "./workflow.model";
import type { TransitionInput, TransitionRules } from "./workflow.rules";
import type { WorkflowMongo } from "./workflow.service";

// Checks each transition's conditions and effects against the project as they
// are saved. `workflow.errors.invalid` with the refused path otherwise.
export class TransitionParts {
  private readonly effects: RuleParts;

  constructor(
    private readonly mongo: WorkflowMongo,
    isMember: IsMember,
    private readonly projectId: ObjectId,
  ) {
    this.effects = new RuleParts(
      mongo as unknown as AutomationsMongo,
      isMember,
      projectId,
      workflowInvalid,
    );
  }

  // In the order of the transitions.
  async of(inputs: readonly TransitionInput[]): Promise<TransitionRules[]> {
    const parts: TransitionRules[] = [];
    for (const [i, input] of inputs.entries()) {
      const path = `transitions.${i}`;
      parts.push({
        conditions: await this.conditions(
          input.conditions ?? [],
          `${path}.conditions`,
        ),
        effects: await this.effects.actions(
          input.effects ?? [],
          `${path}.effects`,
        ),
      });
    }
    return parts;
  }

  private async conditions(
    inputs: readonly WorkflowConditionInput[],
    base: string,
  ): Promise<ConditionDocument[]> {
    const stored: ConditionDocument[] = [];
    for (const [i, input] of inputs.entries()) {
      stored.push(await this.condition(input, `${base}.${i}`));
    }
    return stored;
  }

  private async condition(
    input: WorkflowConditionInput,
    path: string,
  ): Promise<ConditionDocument> {
    const empty = { field: null, roles: null };
    if (input.requiredField) {
      const field = await this.field(
        input.requiredField.field,
        `${path}.requiredField.field`,
      );
      return { ...empty, kind: "requiredField", field };
    }
    if (input.role) {
      const roles = [...new Set(input.role.roles)];
      return { ...empty, kind: "role", roles };
    }
    if (input.childrenDone) return { ...empty, kind: "childrenDone" };
    throw workflowInvalid(`${path}.childrenDone`);
  }

  // An archived custom field is accepted, so that a stored workflow can be
  // saved again.
  private async field(given: string, path: string): Promise<string> {
    if (isBuiltInField(given)) return given;
    const id = given.startsWith(CUSTOM_FIELD)
      ? given.slice(CUSTOM_FIELD.length)
      : "";
    const found = OBJECT_ID.test(id)
      ? await this.mongo.db.customFields.findById(new ObjectId(id))
      : undefined;
    if (!found?.projectId.equals(this.projectId)) throw workflowInvalid(path);
    return `${CUSTOM_FIELD}${found.id}`;
  }
}
