// What other modules and the server may import from automations.

export {
  type Effect,
  type EffectKind,
  type EffectsProgress,
  type EffectTarget,
  runEffects,
  type StepResult,
} from "./automations.effects";

// The worker opens the database and Redis, so it is loaded when started.
export async function startAutomationWorker() {
  const { startAutomationWorker: start } = await import("./automations.worker");
  return start();
}
