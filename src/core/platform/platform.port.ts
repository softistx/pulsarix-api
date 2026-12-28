import type { Operators, PlatformLog } from "@softistx/alxia-operators";
import type { PlatformOrganisationsService } from "./platform-organisations.service";

// What the console asks of the app: the operators of the platform, the log
// their actions are recorded in and the organisations as the console sees them
// (src/config/operators.ts).
export interface PlatformOperators extends Operators {
  log: PlatformLog;
  organisations: PlatformOrganisationsService;
}
