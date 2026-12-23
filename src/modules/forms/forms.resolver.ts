import type { Resolvers } from "@/generated/graphql/resolvers";
import { requirePermission } from "../../core/access";
import { dataLoaders } from "../data-loaders";
import {
  formsManager,
  formsReader,
  publisher,
  translator,
} from "./forms.resolver-support";
import {
  differs,
  PRESETS,
  presetDescriptions,
  presetNames,
  translationSummary,
  translationsOf,
  withAutomatic,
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
        mainLanguage: input.mainLanguage ?? ctx.language,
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
    setFormLanguages: async (_, { id, projectId, languages }, ctx) =>
      (await translator(ctx)).setLanguages(id, projectId, languages),
    takeFormTranslationProposal: async (_, args, ctx) =>
      (await translator(ctx)).takeProposal(
        args.id,
        args.projectId,
        args.language,
        args.path,
      ),
    reviewFormTranslations: async (_, { id, projectId, language }, ctx) =>
      (await translator(ctx)).review(id, projectId, language),
  },
  Project: {
    forms: async (project, _, ctx) =>
      dataLoaders(ctx).forms.byProject.load(project.id),
  },
  Form: {
    id: (form) => form.id,
    projectId: (form) => form.projectId.toHexString(),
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
      if (!version) return true;
      const automatic = await dataLoaders(ctx).forms.automatic.load(form.id);
      const { definition } = withAutomatic(form, automatic);
      return differs(definition, version.definition);
    },
    translations: async (form, _, ctx) =>
      translationsOf(
        form,
        await dataLoaders(ctx).forms.automatic.load(form.id),
      ),
    translationSummary: async (form, _, ctx) =>
      translationSummary(
        form,
        await dataLoaders(ctx).forms.automatic.load(form.id),
      ),
  },
  FormTranslation: {
    state: ({ state }) => (state === "to-review" ? "to_review" : state),
  },
  FormVersion: {
    id: (version) => version.id,
  },
};
