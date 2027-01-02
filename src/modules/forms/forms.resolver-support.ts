import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { dataLoaders } from "../data-loaders";
import {
  formTranslationCapReached,
  formTranslationUnavailable,
} from "./forms.errors";
import { queueTranslation } from "./forms.translation-queue";
import {
  translationAvailable,
  translationSetup,
} from "./forms.translation-setup";
import type { FormDocument, FormLanguage, ProjectFormDocument } from "./models";
import { currentPairs, mappingHolds, questionsOf } from "./rules";
import {
  AvailabilityService,
  FormsService,
  LinkedFieldsService,
  LinksService,
  PublicationService,
  TranslationsService,
  TranslationUsageService,
} from "./services";

interface RetryArgs {
  id: string;
  language?: FormLanguage | null | undefined;
}

// The services of the request's organisation, each once the guard let the
// viewer in.
export async function formsReader(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:read");
  return new FormsService(mongo);
}

export async function formsManager(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new FormsService(mongo);
}

export async function availability(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new AvailabilityService(mongo);
}

export async function linkedFields(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new LinkedFieldsService(mongo);
}

// Runs a write of a form, then queues its translation.
export async function thenTranslated(
  ctx: Context,
  write: () => Promise<FormDocument>,
) {
  const { tenant } = await requirePermission(ctx, "organisation:manage");
  const form = await write();
  queueTranslation(tenant._id.toHexString(), form);
  return form;
}

export async function retriedTranslations(
  ctx: Context,
  { id, language }: RetryArgs,
) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  const setup = translationSetup();
  if (!translationAvailable(setup)) throw formTranslationUnavailable();
  const usage = new TranslationUsageService(mongo);
  const { reached } = await usage.read(setup.now(), setup.monthlyCap);
  if (reached) throw formTranslationCapReached();
  return thenTranslated(ctx, () =>
    new TranslationsService(mongo).retry(id, language ?? null),
  );
}

export async function usageOfMonth(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  const { now, monthlyCap } = translationSetup();
  return new TranslationUsageService(mongo).read(now(), monthlyCap);
}

export async function publisher(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return {
    publication: new PublicationService(mongo),
    by: requireViewer(ctx).id,
  };
}

export async function translator(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new TranslationsService(mongo);
}

export async function linker(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new LinksService(mongo);
}

// The link's mappings, each saying whether it still prefills anything.
export async function mappingsRead(ctx: Context, link: ProjectFormDocument) {
  if (link.mappings.length === 0) return [];
  const loaders = dataLoaders(ctx).forms;
  const form = await loaders.form.load(link.formId.toHexString());
  const versionId = form?.publishedVersionId?.toHexString();
  const published = versionId ? await loaders.version.load(versionId) : null;
  const questions = questionsOf(published?.definition, form?.draft);
  const fields = await loaders.fields.load(link.projectId.toHexString());
  return link.mappings.map((mapping) => ({
    ...mapping,
    options: currentPairs(mapping, questions),
    broken: !mappingHolds(mapping, questions, fields),
  }));
}
