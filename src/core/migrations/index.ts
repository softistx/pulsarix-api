import { issueTypes } from "./2026-11-21-issue-types.migration";
import { requestLinks } from "./2026-11-22-request-links.migration";
import { planRank } from "./2026-11-26-plan-rank.migration";
import { defaultedFields } from "./2026-12-07-defaulted-fields.migration";
import { defaultTemplates } from "./2026-12-21-default-templates.migration";
import { formLanguages } from "./2026-12-23-form-languages.migration";
import { noticeHistory } from "./2026-12-23-notice-history.migration";
import { organisationForms } from "./2026-12-25-organisation-forms.migration";
import { formCodesConditions } from "./2026-12-26-form-codes-conditions.migration";
import { formFieldWidths } from "./2026-12-26-form-field-widths.migration";
import { searchKeys } from "./2026-12-30-search-keys.migration";
import { formGrid } from "./2026-12-31-form-grid.migration";
import { sendingMessage } from "./2027-01-01-sending-message.migration";
import { formOnlineSince } from "./2027-01-02-form-online-since.migration";

// The data migrations, in EXECUTION order: the only list `provision` and `migrateAtBoot`
// read: run on every organisation database and recorded
// there by id (`nxgt_migrations`). It only grows: a migration is appended at
// the end, and a merged one is never edited, reordered or removed (a fix is a
// new migration). A migration imports no module (models evolve): it writes
// through the driver's `Db`, in the transaction `migrate` gives it.
export const migrations = [
  issueTypes,
  requestLinks,
  planRank,
  defaultedFields,
  defaultTemplates,
  formLanguages,
  noticeHistory,
  organisationForms,
  formFieldWidths,
  formCodesConditions,
  searchKeys,
  formGrid,
  sendingMessage,
  formOnlineSince,
];
