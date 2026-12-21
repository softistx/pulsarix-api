import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { LinksMongo } from "./links.service";
import {
  directionOf,
  type IssueLinkView,
  isSettled,
  otherEnd,
  seenProject,
} from "./links.utils";

// The links of issues and whether they are blocked, per request: a list of
// issues asks for many at once, so a page is a few reads, not a few per issue.
// `mongoOf` runs the read guard (once per batch). Keys are issue ids.
export function linksLoaders(mongoOf: () => Promise<LinksMongo>) {
  return {
    // The links of each issue as it reads them, the other issues of a project
    // the viewer cannot see left out.
    links: new DataLoader<string, IssueLinkView[]>(async (ids) => {
      const mongo = await mongoOf();
      const keys = ids.map((id) => toObjectId(id));
      const links = await mongo.db.issueLinks.findMany({
        filter: { $or: [{ fromId: { $in: keys } }, { toId: { $in: keys } }] },
        sort: { _id: 1 },
      });
      const issues = await mongo.db.issues.findMany({
        filter: {
          _id: {
            $in: links.flatMap((link) => [link.fromId, link.toId]),
          },
        },
      });
      const projects = await mongo.db.projects.findMany({
        filter: { _id: { $in: issues.map((issue) => issue.projectId) } },
      });
      const issueOf = new Map(issues.map((issue) => [issue.id, issue]));
      const projectOf = new Map(
        projects.map((project) => [project.id, project]),
      );
      return ids.map((id) =>
        links
          .filter(
            (link) =>
              link.fromId.toHexString() === id ||
              link.toId.toHexString() === id,
          )
          .flatMap((link) => {
            const other = issueOf.get(otherEnd(link, id).toHexString());
            const project =
              other && projectOf.get(other.projectId.toHexString());
            if (!other || !seenProject(project)) return [];
            const own = link.fromId.toHexString() === id;
            return [
              {
                id: link.id,
                direction: directionOf(link.kind, own),
                issue: other,
              },
            ];
          }),
      );
    }),
    // Whether an issue has a blocker that is neither done nor cancelled (a
    // blocker the viewer cannot see counts).
    blocked: new DataLoader<string, boolean>(async (ids) => {
      const mongo = await mongoOf();
      const links = await mongo.db.issueLinks.findMany({
        filter: {
          kind: "blocks",
          toId: { $in: ids.map((id) => toObjectId(id)) },
        },
      });
      const blockers = await mongo.db.issues.findMany({
        filter: { _id: { $in: links.map((link) => link.fromId) } },
      });
      const statuses = await mongo.db.statuses.findMany({
        filter: { _id: { $in: blockers.map((issue) => issue.statusId) } },
      });
      const category = new Map(
        statuses.map((status) => [status.id, status.category]),
      );
      const open = new Set(
        blockers
          .filter(
            (issue) => !isSettled(category.get(issue.statusId.toHexString())),
          )
          .map((issue) => issue.id),
      );
      return ids.map((id) =>
        links.some(
          (link) =>
            link.toId.toHexString() === id &&
            open.has(link.fromId.toHexString()),
        ),
      );
    }),
  };
}
