import DataLoader from "dataloader";
import type { ObjectId } from "mongodb";
import { grouped, idOrInvalid } from "../../../core/shared/ids";
import type { KeysCore } from "../services/keys.service";
import {
  type FormPublicLinkView,
  formPublicLinkOf,
} from "../utils/public-link.utils";

export interface LinksReading {
  core: KeysCore;
  organisationId: ObjectId;
}

// The live public link of each `projectId:formId`; null without one, and to a
// viewer who may not manage the project. One read per batch.
export const publicLinksLoader = (
  reading: () => Promise<LinksReading | null>,
) =>
  new DataLoader<string, FormPublicLinkView | null>(async (pairs) => {
    const allowed = await reading();
    if (!allowed) return pairs.map(() => null);
    const wanted = pairs.map((pair) => pair.split(":"));
    const links = await allowed.core.db.widgetKeys.findMany({
      filter: {
        organisationId: allowed.organisationId,
        kind: "link",
        projectId: { $in: wanted.map(([p]) => idOrInvalid(p ?? "")) },
        formIds: { $in: wanted.map(([, f]) => idOrInvalid(f ?? "", "formId")) },
        revokedAt: null,
      },
    });
    const listed = links.map((link) => ({
      pair: `${link.projectId}:${link.formIds?.[0]}`,
      link: formPublicLinkOf(link),
    }));
    return grouped(pairs, listed, (one) => one.pair).map(
      ([found]) => found?.link ?? null,
    );
  });
