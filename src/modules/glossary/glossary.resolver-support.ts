import { requireMember, requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import type { GlossaryMongo } from "./glossary.mongo";
import { GlossaryService } from "./glossary.service";

const service = ({ mongo }: { mongo: unknown }) =>
  new GlossaryService(mongo as GlossaryMongo);

// The glossary of the request's organisation, read by any member.
export const reader = async (ctx: Context) => service(await requireMember(ctx));

// The same, for those who administer the organisation.
export const manager = async (ctx: Context) =>
  service(await requirePermission(ctx, "organisation:manage"));
