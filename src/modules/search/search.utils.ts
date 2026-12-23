import type { Permission } from "@softistx/alxia-access";
import { searchKey } from "@softistx/mongo/search";
import type { ModuleMongo } from "../../config/db";
import { can, requirePermission } from "../../core/access";
import type { MemberView } from "../../core/members";
import { queryWords } from "../../core/shared/search-words";
import type { Context } from "../../http/context";

export type SearchMongo = ModuleMongo<"search">;

export const MAX_QUERY = 200;
export const MAX_FIRST = 50;

export type Kind = "issue" | "project" | "member";

// What reading each kind needs: the permission of the module that owns it.
const needs: Record<Kind, Permission> = {
  issue: "issue:read",
  project: "project:read",
  member: "member:read",
};
const everyKind = Object.keys(needs) as Kind[];

// The kinds to search: the ones asked for, each of which the viewer must hold
// the permission of (403 otherwise), or every kind the viewer may read.
export async function allowed(
  ctx: Context,
  asked: readonly Kind[] | null | undefined,
) {
  if (asked && asked.length > 0) {
    for (const kind of new Set(asked))
      await requirePermission(ctx, needs[kind]);
    return new Set(asked);
  }
  const held = new Set<Kind>();
  for (const kind of everyKind) if (await can(ctx, needs[kind])) held.add(kind);
  return held;
}

// An issue key as typed: `abc-12`, any case.
const KEY = /^[a-z][a-z0-9]{1,9}-\d{1,9}$/i;

export const issueKeyOf = (query: string) =>
  KEY.test(query) ? query.toUpperCase() : null;

// A project key as typed: `abc`, any case.
const PROJECT_KEY = /^[a-z][a-z0-9]{1,9}$/i;

export const projectKeyOf = (query: string) =>
  PROJECT_KEY.test(query) ? query.toUpperCase() : null;

interface Searchable {
  _id: { equals(other: unknown): boolean };
}

// The documents whose headline fields (`title`: key, title or name) hold every
// word of the query, then, while the page is not full, the ones that need the
// description too; newest first in each. A document found twice keeps its
// first place, and `head` (an exact key) comes before both.
export async function ranked<D extends Searchable>(
  first: number,
  find: {
    title(limit: number): Promise<D[]>;
    anywhere(limit: number): Promise<D[]>;
  },
  head: D[] = [],
): Promise<D[]> {
  const found: D[] = [...head];
  const add = (more: D[]) => {
    for (const doc of more) {
      if (found.length >= first) return;
      if (!found.some((seen) => seen._id.equals(doc._id))) found.push(doc);
    }
  };
  add(await find.title(first + head.length));
  // The wide pass finds the title hits again: room for them and for new ones.
  if (found.length < first) add(await find.anywhere(first + found.length));
  return found;
}

// How well a member matches, 0 for not at all: the name equal to the query,
// a word of the name starting with it, the name containing it, the e-mail
// starting with it, the e-mail containing it. Several words must all match, in
// any order, and the weakest one decides.
export function memberScore(member: MemberView, query: string): number {
  const name = searchKey(member.name);
  const email = searchKey(member.email);
  const words = queryWords(query);
  if (words.length === 0) return 0;
  if (name === words.join(" ")) return 5;
  return Math.min(...words.map((word) => wordScore(name, email, word)));
}

function wordScore(name: string, email: string, word: string): number {
  if (name.split(/[\s'-]+/).some((part) => part.startsWith(word))) return 4;
  if (name.includes(word)) return 3;
  if (email.startsWith(word)) return 2;
  if (email.includes(word)) return 1;
  return 0;
}

// Active members only: a deactivated account is not offered. Best match
// first, then by name.
export function searchMembers(
  members: readonly MemberView[],
  query: string,
  first: number,
): MemberView[] {
  return members
    .filter((member) => member.active)
    .map((member) => ({ member, score: memberScore(member, query) }))
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.member.name.localeCompare(b.member.name) ||
        a.member.id.localeCompare(b.member.id),
    )
    .slice(0, first)
    .map(({ member }) => member);
}
