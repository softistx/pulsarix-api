import type { StatusCategory } from "./projects.model";

// The workflow a new project starts with, in order.
export const defaultWorkflow: readonly {
  name: string;
  category: StatusCategory;
  colour: string;
}[] = [
  { name: "Triage", category: "triage", colour: "#9ca3af" },
  { name: "Backlog", category: "backlog", colour: "#6b7280" },
  { name: "Todo", category: "todo", colour: "#3b82f6" },
  { name: "In progress", category: "inProgress", colour: "#f59e0b" },
  { name: "Done", category: "done", colour: "#22c55e" },
  { name: "Cancelled", category: "cancelled", colour: "#ef4444" },
];

// A project's previous keys once its key goes from `current` to `next`: the
// old key joins the list (once), and `next` leaves it when the project goes
// back to a key it had.
export const nextPreviousKeys = (
  previous: readonly string[],
  current: string,
  next: string,
): string[] => [...new Set([...previous, current])].filter((k) => k !== next);
