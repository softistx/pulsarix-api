import type { Resolvers } from "@/generated/graphql/resolvers";
import { requirePermission } from "../../core/access";
import { dataLoaders } from "../data-loaders";
import { formsManager, formsReader, publisher } from "./forms.resolver-support";
import {
  differs,
  languageOf,
  PRESETS,
  presetDescriptions,
  presetNames,
} from "./rules";

export const formsResolvers: Resolvers = {
  Query: {
    form: async (_, { id, projectId }, ctx) =>
      (await formsReader(ctx)).get(id, projectId),
    formPresets: async (_, __, ctx) => {
      await requirePermission(ctx, "project:read");
      return PRESETS.map((id) => ({
        id,
        names: presetNames[id],
        descriptions: presetDescriptions[id],
      }));
    },
  },
  Mutation: {
    createForm: async (_, { input }, ctx) =>
      (await formsManager(ctx)).create({
        projectId: input.projectId,
        name: input.name,
        preset: input.preset,
        mainLanguage: input.mainLanguage
          ? languageOf(input.mainLanguage)
          : ctx.language,
      }),
    duplicateForm: async (_, { id, projectId, name }, ctx) =>
      (await formsManager(ctx)).duplicate(id, projectId, name),
    renameForm: async (_, { id, projectId, name }, ctx) =>
      (await formsManager(ctx)).rename(id, projectId, name),
    saveFormDraft: async (_, { id, projectId, input }, ctx) =>
      (await formsManager(ctx)).saveDraft(
        id,
        projectId,
        input.version,
        input.definition,
      ),
    publishForm: async (_, { id, projectId, version }, ctx) => {
      const { publication, by } = await publisher(ctx);
      return publication.publish(id, projectId, by, version);
    },
    discardFormDraft: async (_, { id, projectId }, ctx) =>
      (await formsManager(ctx)).discard(id, projectId),
    deleteForm: async (_, { id, projectId }, ctx) =>
      (await formsManager(ctx)).delete(id, projectId),
  },
  Project: {
    forms: async (project, _, ctx) =>
      dataLoaders(ctx).forms.byProject.load(project.id),
  },
  Form: {
    id: (form) => form.id,
    projectId: (form) => form.projectId.toHexString(),
    mainLanguage: (form) => (form.mainLanguage === "en" ? "EN" : "FR"),
    published: (form, _, ctx) =>
      form.publishedVersionId
        ? dataLoaders(ctx).forms.version.load(
            form.publishedVersionId.toHexString(),
          )
        : null,
    unpublishedChanges: async (form, _, ctx) => {
      if (!form.publishedVersionId) return true;
      const version = await dataLoaders(ctx).forms.version.load(
        form.publishedVersionId.toHexString(),
      );
      return !version || differs(form.draft, version.definition);
    },
  },
  FormVersion: {
    id: (version) => version.id,
  },
  LocalizedText: {
    language: (text) => (text.language === "en" ? "EN" : "FR"),
  },
};
