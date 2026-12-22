// What other modules and the server may import from automations.

export {
  type Effect,
  type EffectKind,
  type EffectsProgress,
  type EffectTarget,
  runEffects,
  type StepResult,
} from "./automations.effects";
export type { EngineDeps } from "./automations.engine";
export {
  type Action,
  action,
  outcome,
  RUN_TTL,
  step,
} from "./automations.model";
export { runRecorded } from "./automations.run-loop";
export { actionView } from "./automations.utils";
export {
  type AutomationsMongo,
  type IsMember,
  RuleParts,
} from "./automations.validation";

// The worker opens the database and Redis, so it is loaded when started.
export async function startAutomationWorker() {
  const { startAutomationWorker: start } = await import("./automations.worker");
  return start();
}

export async function serverEngineDeps() {
  const { serverEngineDeps: deps } = await import("./automations.worker");
  return deps();
}
