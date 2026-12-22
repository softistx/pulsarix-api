// What the server may import from workflow.

// The worker opens the database and Redis, so it is loaded when started.
export async function startWorkflowWorker() {
  const { startWorkflowWorker: start } = await import("./workflow.worker");
  return start();
}
