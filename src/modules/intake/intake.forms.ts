import { ObjectId } from "mongodb";
import type { FormUsage } from "../forms/public";

// A form is in use while a key that still answers shows it: a disabled key
// counts (it can be enabled again), a revoked one does not (it is unknown for
// good). The keys are core documents, read outside the deleting transaction;
// assigning a form takes the project's lock that the deletion holds.
export const formShownByKey: FormUsage = async (_, formId) => {
  // Imported on use: config/db reads the module list, which reads this file.
  const { coreMongo } = await import("../../config/db");
  return coreMongo.db.widgetKeys.exists({
    formId: new ObjectId(formId),
    revokedAt: null,
  });
};
