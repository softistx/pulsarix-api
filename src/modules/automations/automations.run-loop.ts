import {
  type Effect,
  type EffectTarget,
  runEffects,
} from "./automations.effects";
import type { AutomationRunDocument } from "./automations.model";
import { outcomeOf } from "./automations.rules";

export type RunProgress = Partial<
  Pick<AutomationRunDocument, "steps" | "outcome" | "error">
>;

// Applies a recorded run's effects from the step after the last recorded one,
// records each as soon as it is in, then closes the run. An infrastructure
// failure is thrown, for the job to be retried; after the last attempt the run
// is first closed as interrupted, so that it shows. A crash between an effect
// and its record repeats that one effect.
export async function runRecorded(
  target: EffectTarget,
  run: Pick<AutomationRunDocument, "steps" | "actions">,
  record: (progress: RunProgress) => Promise<unknown>,
  lastAttempt: boolean,
): Promise<void> {
  const steps = [...run.steps];
  try {
    await runEffects(target, run.actions as Effect[], {
      from: steps.length,
      onStep: async (step) => {
        steps.push(step);
        await record({ steps });
      },
    });
  } catch (error) {
    if (lastAttempt) {
      await record({
        outcome: "failed",
        error: "automations.errors.interrupted",
      });
    }
    throw error;
  }
  await record({
    outcome: outcomeOf(steps),
    error: steps.find((s) => s.errorCode)?.errorCode ?? null,
  });
}
