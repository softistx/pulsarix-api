import DataLoader from "dataloader";
import { type ListedForm, listedForms } from "../../forms/public";
import type { WidgetKeyDocument } from "../models";
import type { KeysReading } from "./form-keys.data-loader";

// The forms each key lists, in its order, usable or not. One read per batch; a
// key written again in the same request is read again.
export const keyFormsLoader = (reading: () => Promise<KeysReading | null>) =>
  new DataLoader<WidgetKeyDocument, ListedForm[], string>(
    async (keys) => {
      const allowed = await reading();
      if (!allowed) return keys.map(() => []);
      return listedForms(
        allowed.mongo,
        keys.map((key) => ({
          projectId: key.projectId,
          formIds: key.formIds ?? [],
        })),
      );
    },
    { cacheKeyFn: (key) => `${key.id}:${key.version}` },
  );
