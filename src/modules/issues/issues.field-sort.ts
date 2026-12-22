import {
  decodeCursor,
  encodeCursor,
  InvalidCursorError,
} from "@softistx/mongo";
import { ObjectId } from "mongodb";
import { type CustomFieldDocument, isChoice } from "../fields/public";
import { valuePath } from "./issues.field-filter";
import type { IssueDocument } from "./issues.model";
import type { IssuesMongo } from "./issues.types";

interface PageArgs {
  filter: Record<string, unknown>;
  direction: "asc" | "desc";
  limit: number;
  after: string | null;
  scope: string;
}

// The place of the first chosen option in the field's order, -1 for none.
function position(field: CustomFieldDocument) {
  const order = field.options.map((o) => o.id.toHexString());
  const chosen = {
    $filter: {
      input: order,
      cond: { $in: ["$$this", { $ifNull: [`$${valuePath(field)}`, []] }] },
    },
  };
  return {
    $ifNull: [{ $indexOfArray: [order, { $arrayElemAt: [chosen, 0] }] }, -1],
  };
}

// `sortHas` (1 when the issue shows a value) and `sortValue`, so that issues
// without one come first ascending and a cursor compares like with like.
function sortKeys(field: CustomFieldDocument) {
  const path = `$${valuePath(field)}`;
  const value = isChoice(field.kind) ? position(field) : path;
  const stored = isChoice(field.kind)
    ? { $gte: [position(field), 0] }
    : { $ne: [{ $type: path }, "missing"] };
  const present =
    field.types.length === 0
      ? stored
      : {
          $and: [
            stored,
            { $in: [{ $ifNull: ["$type", "task"] }, field.types] },
          ],
        };
  return {
    sortHas: { $cond: [present, 1, 0] },
    sortValue: { $cond: [present, value, null] },
  };
}

// The issues after the cursor's, in (sortHas, sortValue, _id) order.
function past(cursor: string, key: string, direction: "asc" | "desc") {
  const { values } = decodeCursor(cursor, key);
  const [has, value, id] = values;
  if (values.length !== 3 || (has !== 0 && has !== 1)) {
    throw new InvalidCursorError("Invalid cursor: unexpected shape");
  }
  if (!(id instanceof ObjectId)) {
    throw new InvalidCursorError("Invalid cursor: unexpected shape");
  }
  const beyond = direction === "asc" ? "$gt" : "$lt";
  // `$eq` keeps a forged object from reading as an operator.
  return {
    $or: [
      { sortHas: { [beyond]: has } },
      { sortHas: has, sortValue: { [beyond]: value } },
      { sortHas: has, sortValue: { $eq: value }, _id: { [beyond]: id } },
    ],
  };
}

// A page of issues ordered by computed keys, so it pages by its own
// aggregation; `scope` binds the cursor to the list and to what the keys read.
async function pageByKeys(
  mongo: IssuesMongo,
  { filter, direction, limit, after, scope }: PageArgs,
  name: string,
  keys: ReturnType<typeof sortKeys> | { sortHas: number; sortValue: object },
) {
  const hash = new Bun.CryptoHasher("sha256").update(scope).digest("hex");
  const key = `${name}:${direction}#${hash.slice(0, 16)}`;
  const order = direction === "asc" ? 1 : -1;
  const rows = (await mongo.db.issues.raw
    .aggregate([
      { $match: filter },
      { $addFields: keys },
      ...(after ? [{ $match: past(after, key, direction) }] : []),
      { $sort: { sortHas: order, sortValue: order, _id: order } },
      { $limit: limit + 1 },
      { $project: { sortHas: 1, sortValue: 1 } },
    ])
    .toArray()) as { _id: ObjectId; sortHas: number; sortValue: unknown }[];
  const page = rows.slice(0, limit);
  const found = await mongo.db.issues.findMany({
    filter: { _id: { $in: page.map((row) => row._id) } },
  });
  const byId = new Map(found.map((issue) => [issue.id, issue]));
  const last = page.at(-1);
  return {
    items: page.flatMap((row): IssueDocument[] => {
      const issue = byId.get(row._id.toHexString());
      return issue ? [issue] : [];
    }),
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({
            key,
            values: [last.sortHas, last.sortValue, last._id],
          })
        : null,
  };
}

export function pageByField(
  mongo: IssuesMongo,
  { field, ...page }: PageArgs & { field: CustomFieldDocument },
) {
  return pageByKeys(mongo, page, "customField", sortKeys(field));
}

// A page of a project's issues in its statuses' order. The order is part of
// the cursor's scope: a cursor of another order would skip or repeat issues.
export async function pageByStatus(
  mongo: IssuesMongo,
  { projectId, ...page }: PageArgs & { projectId: ObjectId },
) {
  const statuses = await mongo.db.statuses.findMany({
    filter: { projectId },
    sort: { order: 1, _id: 1 },
  });
  const order = statuses.map((status) => status._id);
  return pageByKeys(
    mongo,
    { ...page, scope: `${page.scope}:${order.join()}` },
    "status",
    { sortHas: 1, sortValue: { $indexOfArray: [order, "$statusId"] } },
  );
}
