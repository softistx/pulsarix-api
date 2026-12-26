import type { IntakeMongo } from "../intake.types";
import { filesLoader } from "./files.data-loader";
import { formKeysLoader, type KeysReading } from "./form-keys.data-loader";
import {
  issueReportsLoader,
  waitingClientsLoader,
} from "./issue-reports.data-loader";
import { keyFormsLoader } from "./key-forms.data-loader";
import { linksLoader } from "./links.data-loader";
import { pendingLoader } from "./pending.data-loader";
import {
  type LinksReading,
  publicLinksLoader,
} from "./public-links.data-loader";
import { publicStateLoader } from "./public-state.data-loader";

// The inbox's per-request loaders, one set per request context (see
// src/modules/data-loaders.ts). `mongoOf` runs the inbox guard; `readOf` the
// issue read guard, for what an issue shows every reader (`waitingClients`);
// `keysOf` answers null to a viewer who may not read the widget keys,
// `publicLinksOf` to one who may not manage projects.
export const intakeLoaders = (
  mongoOf: () => Promise<IntakeMongo>,
  readOf: () => Promise<IntakeMongo>,
  keysOf: () => Promise<KeysReading | null>,
  publicLinksOf: () => Promise<LinksReading | null>,
) => ({
  publicLinks: publicLinksLoader(publicLinksOf),
  formKeys: formKeysLoader(keysOf),
  keyForms: keyFormsLoader(keysOf),
  issueReports: issueReportsLoader(mongoOf),
  waitingClients: waitingClientsLoader(readOf),
  files: filesLoader(mongoOf),
  links: linksLoader(mongoOf),
  pending: pendingLoader(mongoOf),
  publicState: publicStateLoader(mongoOf),
});
