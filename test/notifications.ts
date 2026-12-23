import type { ObjectId } from "mongodb";
import { type AuthApp, memberWith, ownerWithOrganisation } from "~/auth";
import { subscribe } from "~/sse";
import { coreMongo, tenancy } from "../src/config/db";
import {
  handOver,
  type NotificationsMongo,
} from "../src/modules/notifications/services";

export const CreateProject = `mutation($input: CreateProjectInput!) {
  createProject(input: $input) { id }
}`;
export const CreateIssue = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id key }
}`;
export const UpdateIssue = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;
export const Watch = `mutation($id: ID!, $projectId: ID!) { watchIssue(id: $id, projectId: $projectId) { id } }`;
export const AddComment = `mutation($issueId: ID!, $input: AddCommentInput!, $projectId: ID!) {
  addComment(issueId: $issueId, input: $input, projectId: $projectId) { id }
}`;
export const EditComment = `mutation($id: ID!, $input: EditCommentInput!, $projectId: ID!) {
  editComment(id: $id, input: $input, projectId: $projectId) { id }
}`;
export const List = `query($unread: Boolean, $first: Int! = 20, $after: String) {
  notices(unread: $unread, first: $first, after: $after) {
    edges { node { id kind activityId issueKey issueTitle actorId commentId readAt } }
    pageInfo { endCursor hasNextPage }
  }
}`;
export const Count = `query { notices(first: 1) { unreadCount } }`;
export const MarkRead = `mutation($ids: [ID!]) { markNoticesRead(ids: $ids) }`;
export const Live = `subscription { notificationReceived { notificationId kind unreadCount } }`;

export interface Row {
  id: string;
  kind: string;
  activityId: string;
  issueKey: string;
  issueTitle: string;
  actorId: string;
  commentId: string | null;
  readAt: string | null;
}

export interface Listed {
  notices: {
    edges: { node: Row }[];
    pageInfo: { endCursor: string | null; hasNextPage: boolean };
  };
}
export interface Counted {
  notices: { unreadCount: number };
}
export const rowsOf = ({ notices }: Listed) =>
  notices.edges.map((edge) => edge.node);

// Hands over rows a spec wrote by hand, in the order given.
export async function handOverRows(organisationId: string, ids: ObjectId[]) {
  const mongo = (await tenancy.databaseOf(
    organisationId,
  )) as unknown as NotificationsMongo;
  for (const id of ids) {
    await handOver({ core: coreMongo, mongo, organisationId }, id);
  }
}

export const mention = (id: string, label = "x") => `Hello @[${label}](${id})`;

export async function setup(kit: AuthApp) {
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const as = (token: string) =>
    kit.client(token, { organisation: organisation.id });
  const asOwner = as(owner.token);
  const { createProject: project } = await asOwner.call<{
    createProject: { id: string };
  }>(CreateProject, { input: { key: "ABC", name: "Alpha" } });
  const issue = async (title = "An issue", assigneeId?: string) =>
    (
      await asOwner.call<{ createIssue: { id: string; key: string } }>(
        CreateIssue,
        { input: { projectId: project.id, title, assigneeId } },
      )
    ).createIssue;
  const ada = await memberWith(kit, organisation.id, owner.token, "member");
  const bob = await memberWith(kit, organisation.id, owner.token, "member");
  const inbox = async (token: string, unread = false) =>
    rowsOf(await as(token).call<Listed>(List, { unread }));
  const live = (token: string) =>
    subscribe<{
      notificationReceived: {
        notificationId: string;
        kind: string;
        unreadCount: number;
      };
    }>(kit, token, { organisation: organisation.id }, Live);
  return {
    owner,
    organisation,
    project,
    asOwner,
    as,
    issue,
    ada,
    bob,
    inbox,
    live,
  };
}
