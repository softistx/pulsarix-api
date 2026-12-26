import type { Resolvers } from "@/generated/graphql/resolvers";
import { requirePermission } from "../../../core/access";
import { dataLoaders } from "../../data-loaders";
import { FormLinksService } from "../services/form-links.service";
import {
  publicFormChallenge,
  publicFormLink,
  submitPublicForm,
} from "../services/public-link.service";
import type { SubmitInput } from "../services/submit.service";
import { type PublicContext, submitted } from "./intake.resolver-support";

// A form's public link (issue #454): the team's two writes and read on
// /graphql, and the UI server's three calls on /public/graphql.

export const publicLinkResolvers: Resolvers = {
  Mutation: {
    setFormPublicLink: async (_, { projectId, formId, active }, ctx) => {
      const { mongo, tenant, core } = await requirePermission(
        ctx,
        "project:manage",
      );
      const links = new FormLinksService(core, mongo, tenant._id.toHexString());
      return links.set(projectId, formId, active);
    },
    renewFormPublicLink: async (_, { projectId, formId }, ctx) => {
      const { mongo, tenant, core } = await requirePermission(
        ctx,
        "project:manage",
      );
      const links = new FormLinksService(core, mongo, tenant._id.toHexString());
      return links.renew(projectId, formId);
    },
  },
  ProjectForm: {
    publicLink: (link, _, ctx) =>
      dataLoaders(ctx).intake.publicLinks.load(
        `${link.projectId}:${link.formId}`,
      ),
  },
};

export const publicLinkQuery = {
  publicFormLink: (_: unknown, args: { key: string }, ctx: PublicContext) =>
    publicFormLink(ctx.intake, args.key, ctx.caller),
  publicFormChallenge: async (
    _: unknown,
    args: { key: string },
    ctx: PublicContext,
  ) => {
    const challenge = await publicFormChallenge(
      ctx.intake,
      args.key,
      ctx.caller,
    );
    return {
      ...challenge,
      expiresAt: new Date(challenge.expiresAt).toISOString(),
    };
  },
};

export const publicLinkMutation = {
  submitPublicForm: (
    _: unknown,
    args: {
      key: string;
      input: SubmitInput;
      captcha: { token: string; nonce: string };
    },
    ctx: PublicContext,
  ) =>
    submitted(
      submitPublicForm(
        ctx.intake,
        args.key,
        args.input,
        args.captcha,
        ctx.caller,
      ),
    ),
};
