import { ObjectId } from "mongodb";
import type {
  WorkflowConditionInput,
  WorkflowEffectInput,
} from "@/generated/graphql/resolvers";
import type { TemplateType } from "../projects/public";
import type { TransitionDocument, WorkflowDocument } from "./workflow.model";

export interface TransitionInput {
  from?: string | null;
  to: string;
  conditions?: readonly WorkflowConditionInput[] | null;
  effects?: readonly WorkflowEffectInput[] | null;
}

export type TransitionRules = Pick<
  TransitionDocument,
  "conditions" | "effects"
>;

export interface Wanted {
  statusIds?: readonly string[] | null;
  transitions?: readonly TransitionInput[] | null;
}

export type Verdict =
  "allowed" | "status-not-in-workflow" | "transition-not-allowed";

type Applicable = Pick<
  WorkflowDocument,
  "type" | "statusIds" | "transitions"
> | null;

// The workflow an issue of `type` follows: its type's, else the project's own,
// else none.
export function applicable<W extends NonNullable<Applicable>>(
  workflows: readonly W[],
  type: TemplateType,
): W | null {
  return (
    workflows.find((w) => w.type === type) ??
    workflows.find((w) => !w.type) ??
    null
  );
}

// The statuses a workflow covers; null is every status of the project.
export function members(workflow: Applicable): Set<string> | null {
  if (!workflow?.type) return null;
  return new Set(workflow.statusIds.map((id) => id.toHexString()));
}

// Whether an issue may go from a status to another of the same project.
export function verdict(
  workflow: Applicable,
  from: string,
  to: string,
): Verdict {
  if (!workflow || from === to) return "allowed";
  const inside = members(workflow);
  if (inside && !inside.has(to)) return "status-not-in-workflow";
  // An issue its workflow does not cover may come back to any of its statuses.
  if (inside && !inside.has(from)) return "allowed";
  if (workflow.transitions.length === 0) return "allowed";
  const allowed = workflow.transitions.some(
    (t) => t.to.toHexString() === to && isFrom(t.from, from),
  );
  return allowed ? "allowed" : "transition-not-allowed";
}

const isFrom = (from: ObjectId | null | undefined, status: string) =>
  !from || from.toHexString() === status;

// The transition whose conditions and effects a move answers to: the one from
// that very status, else the one from any. None for a reorder, for an issue
// its workflow does not cover, or without a matching transition.
export function governing(
  workflow: Applicable,
  from: string,
  to: string,
): TransitionDocument | null {
  if (!workflow || from === to) return null;
  const inside = members(workflow);
  if (inside && !inside.has(from)) return null;
  const toward = workflow.transitions.filter((t) => t.to.toHexString() === to);
  return (
    toward.find((t) => t.from?.toHexString() === from) ??
    toward.find((t) => !t.from) ??
    null
  );
}

// The first input field that does not hold, or null. `all` is the project's
// statuses' ids; ids compare in any case.
export function refusedField(
  type: TemplateType | null,
  wanted: Wanted,
  all: readonly string[],
): string | null {
  const project = new Set(all);
  const given = wanted.statusIds?.map((id) => id.toLowerCase()) ?? null;
  if (given) {
    const distinct = new Set(given);
    if (distinct.size !== given.length) return "statusIds";
    if (given.some((id) => !project.has(id))) return "statusIds";
    if (!type && distinct.size !== project.size) return "statusIds";
  }
  if (type && !given?.length) return "statusIds";
  const inside = type ? new Set(given) : project;
  const seen = new Set<string>();
  for (const [i, transition] of (wanted.transitions ?? []).entries()) {
    const from = transition.from?.toLowerCase() ?? null;
    const to = transition.to.toLowerCase();
    if (from && !inside.has(from)) return `transitions.${i}.from`;
    if (!inside.has(to) || from === to) return `transitions.${i}.to`;
    const key = `${from}>${to}`;
    if (seen.has(key)) return `transitions.${i}`;
    seen.add(key);
  }
  return null;
}

// The transitions to store for accepted input: one that was already there
// keeps its id.
export function keptTransitions(
  wanted: Wanted,
  previous: readonly TransitionDocument[],
  parts: readonly TransitionRules[] = [],
): TransitionDocument[] {
  const key = (from: unknown, to: unknown) => `${from ?? ""}>${to}`;
  const ids = new Map(previous.map((t) => [key(t.from, t.to), t.id]));
  return (wanted.transitions ?? []).map((transition, i) => {
    const from = transition.from
      ? new ObjectId(transition.from.toLowerCase())
      : null;
    const to = new ObjectId(transition.to.toLowerCase());
    const { conditions = [], effects = [] } = parts[i] ?? {};
    const id = ids.get(key(from, to)) ?? new ObjectId();
    return { id, from, to, conditions, effects };
  });
}
