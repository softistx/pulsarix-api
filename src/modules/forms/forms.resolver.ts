import type { Resolvers } from "@/generated/graphql/resolvers";
import { requirePermission } from "../../core/access";
import { dataLoaders } from "../data-loaders";
import { projectNotFound } from "../projects/public";
import { formNotFound } from "./forms.errors";
import {
  availability,
  formsManager,
  formsReader,
  linkedFields,
  linker,
  mappingsRead,
  publisher,
  retriedTranslations,
  thenTranslated,
  translator,
  usageOfMonth,
} from "./forms.resolver-support";
import {
  translationAvailable,
  translationSetup,
} from "./forms.translation-setup";
import {
  blocksOf,
  conditionProblems,
  differs,
  monthOf,
  orderOf,
  PRESETS,
  presetDescriptions,
  presetNames,
  progressOf,
  targetsOf,
  translationSummary,
  translationsOf,
  typesOf,
  withAutomatic,
} from "./rules";

export const formsResolvers: Resolvers = {
  Query: {
    translationUsage: (_, __, ctx) => usageOfMonth(ctx),
    form: async (_, { id }, ctx) => (await formsReader(ctx)).get(id),
    forms: async (_, { includeArchived }, ctx) =>
      (await formsReader(ctx)).list(includeArchived ?? false),
    formPresets: async (_, __, ctx) => {
      await requirePermission(ctx, "project:read");
      return PRESETS.map((id) => ({
        id,
        names: presetNames(id),
        descriptions: presetDescriptions(id),
      }));
    },
  },
  Mutation: {
    createForm: async (_, { input }, ctx) => {
      const forms = await formsManager(ctx);
      return thenTranslated(ctx, () =>
        forms.create({
          name: input.name,
          preset: input.preset,
          processing: input.processing ?? "ticket",
          mainLanguage: input.mainLanguage ?? ctx.language,
        }),
      );
    },
    duplicateForm: async (_, { id, name }, ctx) => {
      const forms = await formsManager(ctx);
      return thenTranslated(ctx, () => forms.duplicate(id, name));
    },
    renameForm: async (_, { id, name }, ctx) =>
      (await formsManager(ctx)).rename(id, name),
    setFormProcessing: async (_, { id, processing }, ctx) =>
      (await formsManager(ctx)).setProcessing(id, processing),
    saveFormDraft: async (_, { id, input }, ctx) => {
      const forms = await formsManager(ctx);
      return thenTranslated(ctx, () =>
        forms.saveDraft(id, input.version, input.definition),
      );
    },
    saveFormQuestionAsGlobalField: async (_, args, ctx) => {
      const { id, version, questionId, name } = args;
      const service = await linkedFields(ctx);
      return thenTranslated(ctx, () =>
        service.saveAsGlobalField(id, version, questionId, name),
      );
    },
    publishForm: async (_, { id, version }, ctx) => {
      const { publication, by } = await publisher(ctx);
      return publication.publish(id, by, version);
    },
    discardFormDraft: async (_, { id }, ctx) => {
      const forms = await formsManager(ctx);
      return thenTranslated(ctx, () => forms.discard(id));
    },
    deleteForm: async (_, { id }, ctx) => (await formsManager(ctx)).delete(id),
    takeFormOffline: async (_, { id }, ctx) =>
      (await availability(ctx)).takeOffline(id),
    putFormOnline: async (_, { id }, ctx) =>
      (await availability(ctx)).putOnline(id),
    archiveForm: async (_, { id }, ctx) =>
      (await formsManager(ctx)).archive(id),
    restoreForm: async (_, { id }, ctx) =>
      (await formsManager(ctx)).restore(id),
    linkForm: async (_, { projectId, formId }, ctx) =>
      (await linker(ctx)).link(projectId, formId),
    unlinkForm: async (_, { projectId, formId }, ctx) =>
      (await linker(ctx)).unlink(projectId, formId),
    setFormTab: async (_, { projectId, formId, tab }, ctx) =>
      (await linker(ctx)).setTab(projectId, formId, tab ?? null),
    setFormMappings: async (_, { projectId, formId, mappings }, ctx) =>
      (await linker(ctx)).setMappings(projectId, formId, mappings),
    setFormLanguages: async (_, { id, languages }, ctx) => {
      const translations = await translator(ctx);
      return thenTranslated(ctx, () =>
        translations.setLanguages(id, languages),
      );
    },
    retryFormTranslations: (_, args, ctx) => retriedTranslations(ctx, args),
    takeFormTranslationProposal: async (_, args, ctx) =>
      (await translator(ctx)).takeProposal(args.id, args.language, args.path),
    reviewFormTranslations: async (_, { id, language }, ctx) =>
      (await translator(ctx)).review(id, language),
  },
  Project: {
    forms: async (project, _, ctx) =>
      dataLoaders(ctx).forms.byProject.load(project.id),
    formLinks: async (project, _, ctx) =>
      dataLoaders(ctx).forms.linksByProject.load(project.id),
  },
  ProjectForm: {
    id: (link) => link.id,
    projectId: (link) => link.projectId.toHexString(),
    formId: (link) => link.formId.toHexString(),
    form: async (link, _, ctx) => {
      const id = link.formId.toHexString();
      const form = await dataLoaders(ctx).forms.form.load(id);
      if (!form) throw formNotFound();
      return form;
    },
    project: async (link, _, ctx) => {
      const id = link.projectId.toHexString();
      const project = await dataLoaders(ctx).forms.project.load(id);
      if (!project) throw projectNotFound();
      return project;
    },
    mappings: (link, _, ctx) => mappingsRead(ctx, link),
  },
  FormMapping: {
    customFieldId: (mapping) => mapping.customFieldId.toHexString(),
  },
  FormMappingOption: {
    fieldOptionId: (pair) => String(pair.fieldOptionId),
  },
  Form: {
    id: (form) => form.id,
    links: (form, _, ctx) => dataLoaders(ctx).forms.linksByForm.load(form.id),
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
    translationProgress: async (form, _, ctx) =>
      progressOf(
        targetsOf(form),
        translationsOf(
          form,
          await dataLoaders(ctx).forms.automatic.load(form.id),
        ),
      ),
    automaticTranslation: async (_, __, ctx) => {
      const setup = translationSetup();
      if (!translationAvailable(setup)) return "unavailable";
      const reached = await dataLoaders(ctx).forms.capReached.load(
        monthOf(setup.now()),
      );
      return reached ? "cap_reached" : "available";
    },
    translationSummary: async (form, _, ctx) =>
      translationSummary(
        form,
        await dataLoaders(ctx).forms.automatic.load(form.id),
      ),
  },
  FormTranslation: {
    state: ({ state }) => (state === "to-review" ? "to_review" : state),
  },
  FormDefinition: {
    conditionProblems: (definition) => conditionProblems(definition),
  },
  // A version published before the grid holds none of its members.
  FormGroup: {
    types: (group) => typesOf(group.condition),
    columns: (group) => group.columns ?? null,
    mixedWidths: (group) => group.mixedWidths ?? false,
    blocks: (group) => blocksOf(group),
    order: (group) => orderOf(group),
  },
  FormBlock: {
    tone: (block) => block.tone ?? null,
  },
  FormField: {
    types: (field) => typesOf(field.condition),
    span: (field) => field.span ?? null,
    newLine: (field) => field.newLine ?? false,
    customFieldId: (field) => field.customFieldId ?? null,
  },
  GlobalCustomField: {
    forms: (field, _, ctx) => dataLoaders(ctx).forms.usingField.load(field.id),
  },
  FormVersion: {
    id: (version) => version.id,
  },
};
