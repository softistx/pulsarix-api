import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import {
  formTranslationCapReached,
  formTranslationUnavailable,
} from "./forms.errors";
import { queueTranslation } from "./forms.translation-queue";
import {
  translationAvailable,
  translationSetup,
} from "./forms.translation-setup";
import type { FormDocument, FormLanguage } from "./models";
import {
  FormsService,
  PublicationService,
  TranslationsService,
  TranslationUsageService,
} from "./services";

interface RetryArgs {
  id: string;
  projectId: string;
  language?: FormLanguage | null | undefined;
}

// The services of the request's organisation, each once the guard let the
// viewer in.
export async function formsReader(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:read");
  return new FormsService(mongo);
}

export async function formsManager(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new FormsService(mongo);
}

// Runs a write of a form, then queues its translation.
export async function thenTranslated(
  ctx: Context,
  write: () => Promise<FormDocument>,
) {
  const { tenant } = await requirePermission(ctx, "project:manage");
  const form = await write();
  queueTranslation(tenant._id.toHexString(), form);
  return form;
}

export async function retriedTranslations(
  ctx: Context,
  { id, projectId, language }: RetryArgs,
) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  const setup = translationSetup();
  if (!translationAvailable(setup)) throw formTranslationUnavailable();
  const usage = new TranslationUsageService(mongo);
  const { reached } = await usage.read(setup.now(), setup.monthlyCap);
  if (reached) throw formTranslationCapReached();
  return thenTranslated(ctx, () =>
    new TranslationsService(mongo).retry(id, projectId, language ?? null),
  );
}

export async function usageOfMonth(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  const { now, monthlyCap } = translationSetup();
  return new TranslationUsageService(mongo).read(now(), monthlyCap);
}

export async function publisher(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return {
    publication: new PublicationService(mongo),
    by: requireViewer(ctx).id,
  };
}

export async function translator(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new TranslationsService(mongo);
}
