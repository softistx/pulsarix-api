import type {
  CountingPlatformLog,
  LogEntry,
  Operator,
  Operators,
} from "@softistx/alxia-operators";
import type { PlatformOrganisationsService } from "./platform-organisations.service";

// The GraphQL `Operator`, under a name the generated types do not take.
export type OperatorModel = Operator;

// The filters of the platform log, as the package reads them.
export type PlatformLogFilter = NonNullable<
  Parameters<CountingPlatformLog["count"]>[0]
>;

// A page of the log with the filters it was read under, so that `totalCount`
// counts the same ones, only when asked.
export interface PlatformLogPageModel {
  items: LogEntry[];
  nextCursor: string | null;
  filter: PlatformLogFilter;
}

// What the console asks of the app: the operators of the platform, the log
// their actions are recorded in and the organisations as the console sees them
// (src/config/operators.ts).
export interface PlatformOperators extends Operators {
  log: CountingPlatformLog;
  organisations: PlatformOrganisationsService;
}
