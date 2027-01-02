import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../../data-loaders";
import { sender, sendings } from "../documents.resolver-support";
import { stateAt } from "../rules";

export const sendingsResolvers: Resolvers = {
  Query: {
    documentSendings: async (_, { filter, first, after }, ctx) =>
      (await sendings(ctx)).list({ filter, first: first ?? 20, after }),
    documentSendingCounts: async (_, { templateId, search }, ctx) =>
      (await sendings(ctx)).counts({ templateId, search }),
    documentSending: async (_, { id }, ctx) => (await sendings(ctx)).get(id),
  },
  Mutation: {
    createDocumentSending: async (_, { input }, ctx) => {
      const { service, by, language } = await sender(ctx);
      return service.create(input, by, language);
    },
    remindDocumentSending: async (_, { id }, ctx) => {
      const { service, by } = await sender(ctx);
      return service.remind(id, by);
    },
    cancelDocumentSending: async (_, { id }, ctx) => {
      const { service, by } = await sender(ctx);
      return service.cancel(id, by);
    },
    resendDocumentSending: async (_, { id }, ctx) => {
      const { service, by } = await sender(ctx);
      return service.resend(id, by);
    },
  },
  DocumentSending: {
    id: (sending) => sending.id,
    templateId: (sending) => sending.templateId.toHexString(),
    state: (sending) => stateAt(sending, new Date()),
    // Versions are never deleted: a sending without one is broken data.
    version: async (sending, _, ctx) => {
      const id = sending.versionId.toHexString();
      const version = await dataLoaders(ctx).documents.version.load(id);
      if (!version) throw new Error(`document version ${id} is missing`);
      return version;
    },
    message: (sending) => sending.message ?? null,
    mailPending: (sending) =>
      sending.pendingMail !== null || (sending.pendingCopies ?? []).length > 0,
    signedAt: (sending) => sending.signedAt ?? null,
    signedFileKey: (sending) => sending.signedFileKey ?? null,
    signedSha256: (sending) => sending.signedSha256 ?? null,
    events: (sending, _, ctx) =>
      dataLoaders(ctx).documents.events.load(sending.id),
  },
  DocumentEvent: {
    id: (event) => event.id,
    by: (event) => event.by ?? null,
  },
};
