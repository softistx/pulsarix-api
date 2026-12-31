import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../../data-loaders";
import {
  documentsManager,
  formsReader,
  publisher,
} from "../documents.resolver-support";

export const templatesResolvers: Resolvers = {
  Query: {
    documentTemplates: async (_, { includeArchived }, ctx) =>
      (await documentsManager(ctx)).list(includeArchived ?? false),
    documentTemplate: async (_, { id }, ctx) =>
      (await documentsManager(ctx)).get(id),
  },
  Mutation: {
    createDocumentTemplate: async (_, { input }, ctx) =>
      (await documentsManager(ctx)).create(input),
    createDocumentTemplateFromForm: async (_, { input }, ctx) => {
      const { documents, forms } = await formsReader(ctx);
      const language = input.language ?? ctx.language;
      return documents.createFromForm(forms, { ...input, language });
    },
    updateDocumentTemplate: async (_, { id, input }, ctx) =>
      (await documentsManager(ctx)).update(id, input),
    publishDocumentTemplate: async (_, { id, version }, ctx) => {
      const { documents, by } = await publisher(ctx);
      return documents.publish(id, by, version);
    },
    archiveDocumentTemplate: async (_, { id }, ctx) =>
      (await documentsManager(ctx)).archive(id),
    restoreDocumentTemplate: async (_, { id }, ctx) =>
      (await documentsManager(ctx)).restore(id),
  },
  DocumentTemplate: {
    id: (template) => template.id,
    published: (template, _, ctx) => {
      const id = template.publishedVersionId?.toHexString();
      return id ? dataLoaders(ctx).documents.version.load(id) : null;
    },
  },
};
