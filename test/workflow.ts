import {
  useWorkflowQueue,
  type WorkflowJob,
} from "../src/modules/workflow/workflow.runs";

// Holds the effect jobs the API enqueues, for a spec to run them.
export function stubWorkflowQueue() {
  const jobs: WorkflowJob[] = [];
  const restore = useWorkflowQueue({
    add: async (job) => {
      jobs.push(job);
    },
    get: async () => undefined,
    retry: async () => {},
  });
  return { jobs, restore };
}
