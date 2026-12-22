import { QueueError } from "@softistx/redis";

interface StoringQueue<T> {
  add(data: T, options: { id: string }): Promise<unknown>;
  get(id: string): Promise<{ state: string } | undefined>;
  retry(id: string): Promise<unknown>;
}

// Enqueues a job a sweep may have enqueued before. The queue ignores an id it
// still stores, a job that failed for good included: that one is put back to
// waiting. A job waiting, delayed or running is left alone.
export async function enqueueOrRetry<T>(
  queue: StoringQueue<T>,
  data: T,
  id: string,
) {
  if ((await queue.get(id))?.state !== "failed") {
    await queue.add(data, { id });
    return;
  }
  try {
    await queue.retry(id);
  } catch (error) {
    // Another sweep put it back first, or the queue dropped it meanwhile.
    if (!(error instanceof QueueError && error.code === "NOT_FOUND")) {
      throw error;
    }
  }
}
