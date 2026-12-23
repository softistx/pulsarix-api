import { GraphQLError } from "graphql";
import type { GlossaryEntry, GlossaryRequest } from "../../glossary/public";
import { isProjectArchived } from "../../projects/public";
import type { FormsMongo } from "../forms.registry";
import { entriesOf } from "../forms.translation-records";
import type {
  Translator,
  TranslatorAnswer,
  TranslatorRequest,
} from "../forms.translator";
import {
  askedKey,
  type Batch,
  monthOf,
  nextBatch,
  outcomesOf,
  requestOf,
  translationsOf,
} from "../rules";
import { TranslationStoreService } from "./translation-store.service";
import { TranslationUsageService } from "./translation-usage.service";

export interface TranslationJob {
  formId: string;
  projectId: string;
}

export interface TranslationJobDeps {
  translator: Translator;
  // The glossary entries that matter to one call.
  glossary: (request: GlossaryRequest) => Promise<GlossaryEntry[]>;
  monthlyCap: number;
  now: () => Date;
  // Something a reader of the form would see changed.
  changed: () => Promise<void>;
}

export interface TranslationAttempt {
  lastAttempt: boolean;
  signal?: AbortSignal | undefined;
}

// Translates what a form is waiting for, call after call, storing each answer
// as it arrives. It reads the form again before each call, so it follows the
// saves made meanwhile.
export class TranslationJobService {
  constructor(
    private readonly mongo: FormsMongo,
    private readonly deps: TranslationJobDeps,
  ) {}

  async run(job: TranslationJob, attempt: TranslationAttempt) {
    const asked = new Set<string>();
    for (;;) {
      const batch = await this.next(job, asked);
      if (!batch || !(await this.translate(job, batch, attempt))) return;
      for (const { path, sourceHash } of batch.texts) {
        asked.add(askedKey(batch.to, path, sourceHash));
      }
    }
  }

  // Null when nothing waits, the form is gone or its project archived.
  private async next(
    { formId, projectId }: TranslationJob,
    asked: Set<string>,
  ) {
    const form = await this.mongo.db.forms.findById(formId);
    if (!form || form.projectId.toHexString() !== projectId) return null;
    if (await isProjectArchived(this.mongo as never, form.projectId)) {
      return null;
    }
    const rows = translationsOf(form, await entriesOf(this.mongo, form._id));
    return nextBatch(form.draft, form.mainLanguage, rows, asked);
  }

  // False when the month's cap lets nothing more be sent.
  private async translate(
    job: TranslationJob,
    batch: Batch,
    attempt: TranslationAttempt,
  ) {
    const glossary = await this.deps.glossary({
      from: batch.from,
      to: batch.to,
      texts: batch.texts.map(({ text }) => text),
    });
    const answer = await this.ask(requestOf(batch, glossary), attempt);
    if (answer) await this.store(job, outcomesOf(batch, answer));
    await this.deps.changed();
    return answer !== null;
  }

  // One call, its estimate reserved against the cap and settled at what was
  // billed. Null when the cap refuses it. A translator that fails is retried
  // with the job; on the last attempt each text is recorded as failed.
  private async ask(
    request: TranslatorRequest,
    { lastAttempt, signal }: TranslationAttempt,
  ): Promise<TranslatorAnswer | null> {
    const { translator, monthlyCap, now } = this.deps;
    const usage = new TranslationUsageService(this.mongo);
    const month = monthOf(now());
    const estimate = Math.max(1, Math.ceil(translator.estimate(request)));
    const reservation = await usage.reserve(month, estimate, monthlyCap);
    if (reservation === "busy" && !lastAttempt) {
      throw new Error("the translation cap is reserved by calls in flight");
    }
    if (reservation !== "reserved") return null;
    let billed = 0;
    try {
      const answer = await translator.translate(request, signal);
      billed = answer.tokens;
      return answer;
    } catch (error) {
      if (!lastAttempt) throw error;
      const failures = request.texts.map(({ id }) => ({
        id,
        reason: "translator-error",
      }));
      return { translations: [], failures, tokens: 0 };
    } finally {
      await usage.settle(month, estimate, billed);
    }
  }

  // A form deleted or a project archived during the call takes nothing.
  private async store(
    job: TranslationJob,
    outcomes: ReturnType<typeof outcomesOf>,
  ) {
    try {
      await new TranslationStoreService(this.mongo).store({
        ...job,
        ...outcomes,
      });
    } catch (error) {
      const code = error instanceof GraphQLError && error.extensions["code"];
      if (
        code !== "forms.errors.not-found" &&
        code !== "forms.errors.project-archived"
      ) {
        throw error;
      }
    }
  }
}
