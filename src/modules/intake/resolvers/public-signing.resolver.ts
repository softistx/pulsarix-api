import type { PublicContext } from "./intake.resolver-support";

// The calls of a signing link (for the UI server): the documents module
// answers them, and counts the address before it reads anything.

export const signingQuery = {
  signingDocument: async (
    _: unknown,
    args: { token: string },
    ctx: PublicContext,
  ) => {
    const found = await ctx.signing.open(args.token, ctx.caller.ip);
    return {
      ...found,
      sentAt: found.sentAt.toISOString(),
      expiresAt: found.expiresAt.toISOString(),
      declinedAt: found.declinedAt?.toISOString() ?? null,
      signedAt: found.signedAt?.toISOString() ?? null,
    };
  },
};

export const signingMutation = {
  declineSigningDocument: async (
    _: unknown,
    args: { token: string; reason?: string | null },
    ctx: PublicContext,
  ) => {
    await ctx.signing.decline(args.token, args.reason, ctx.caller.ip);
    return true;
  },
  signDocument: async (
    _: unknown,
    args: {
      token: string;
      input: Parameters<PublicContext["signing"]["sign"]>[1];
    },
    ctx: PublicContext,
  ) => {
    await ctx.signing.sign(args.token, args.input, ctx.caller.ip);
    return true;
  },
};
