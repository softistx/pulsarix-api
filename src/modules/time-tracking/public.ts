// What other modules may import from time-tracking.

export type {
  TimeGroupedSummaryView,
  TimeGroupView,
} from "./services/time-groups.service";
export type {
  TimeEntryPage,
  TimeSummaryRowView,
  TimeSummaryView,
  TimeWeekView,
} from "./services/time-reports.service";
export type {
  StartedTimerView,
  StoppedTimerView,
} from "./services/timer.service";
export type {
  RunningTimerDocument,
  TimeEntryDocument,
} from "./time-tracking.model";

// The worker opens the database and Redis, so it is loaded when started.
export async function startTimerReminderWorker() {
  const { startTimerReminderWorker: start } = await import(
    "./time-tracking.server"
  );
  return start();
}
