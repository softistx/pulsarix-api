import type { ModuleMongo } from "../../config/db";
import type { TextFormat } from "../issues/public";

export type CommentsMongo = ModuleMongo<"comments">;

// Whether an account is a member of the organisation.
export type IsMember = (accountId: string) => Promise<boolean>;

export interface CommentInput {
  body: string;
  format?: TextFormat | null;
  public?: boolean | null;
}

export interface EditCommentInput {
  body?: string | null;
  format?: TextFormat | null;
  public?: boolean | null;
}
