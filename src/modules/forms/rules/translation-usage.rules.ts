export interface Spent {
  tokens: number;
  stoppedAt: number | null;
}

// The calendar month, in UTC, the cap counts in.
export const monthOf = (now: Date) => now.toISOString().slice(0, 7);

// A raised cap opens the month again.
export const capReached = (spent: Spent | null, cap: number) =>
  cap <= 0 ||
  (spent !== null && (spent.tokens >= cap || (spent.stoppedAt ?? 0) >= cap));
