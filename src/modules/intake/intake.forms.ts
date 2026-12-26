import { ObjectId } from "mongodb";
import type { FormRequests, FormUsage } from "../forms/public";
import type { IntakeMongo } from "./intake.types";

// A form is in use while a key that still answers shows it: a disabled key
// counts (it can be enabled again), a revoked one does not (it is unknown for
// good). The keys are core documents, read outside the deleting transaction;
// assigning a form takes the forms lock that the deletion holds.
export const formShownByKey: FormUsage = async (_, formId, projectId) => {
  // Imported on use: config/db reads the module list, which reads this file.
  const { coreMongo } = await import("../../config/db");
  return coreMongo.db.widgetKeys.exists({
    formId: new ObjectId(formId),
    ...(projectId && { projectId: new ObjectId(projectId) }),
    revokedAt: null,
  });
};

// A request names the form it was sent with, for as long as it is kept.
export const formHasRequests: FormRequests = (mongo, formId) =>
  (mongo as unknown as IntakeMongo).db.clientReports.exists({
    "form.formId": formId,
  });
