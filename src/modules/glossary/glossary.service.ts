import { ConflictError } from "@softistx/mongo";
import { type FieldIssue, invalid, required } from "../../core/shared/errors";
import { idOrInvalid } from "../../core/shared/ids";
import { isShipped } from "../../i18n/shipped";
import {
  termDuplicate,
  termNotFound,
  termStale,
  tooManyTerms,
} from "./glossary.errors";
import { writingGlossary } from "./glossary.lock";
import type { GlossaryTermDocument } from "./glossary.model";
import type { GlossaryMongo } from "./glossary.mongo";
import {
  MAX_TERMS,
  sameTerm,
  shapedTerm,
  type TermChanges,
  type TermRow,
  termKey,
} from "./glossary.rules";

export interface CreateTermInput extends TermChanges {
  term: string;
  sourceLanguage: string;
}

export interface UpdateTermInput extends TermChanges {
  version?: number | null;
}

export interface CorrectionInput {
  sourceLanguage: string;
  term: string;
  language: string;
  label: string;
}

// The organisation's translation glossary. Every write holds the glossary's
// lock, which keeps the limit true; the unique index keeps one row per term.
export class GlossaryService {
  constructor(private readonly mongo: GlossaryMongo) {}

  list(): Promise<GlossaryTermDocument[]> {
    return this.mongo.db.glossaryTerms.findMany({ sort: { termKey: 1 } });
  }

  async create(input: CreateTermInput) {
    const row = this.checked(shapedTerm(null, input, isShipped));
    return this.write(row.term, (tx) => this.insert(tx, row));
  }

  async update(id: string, input: UpdateTermInput) {
    const issues = required(input, [
      "term",
      "sourceLanguage",
      "keepAsIs",
      "translations",
    ]);
    if (issues.length > 0) throw invalid(issues);
    const _id = idOrInvalid(id);
    return this.write(input.term ?? "", async (tx) => {
      const found = await tx.db.glossaryTerms.findById(_id);
      if (!found) throw termNotFound();
      const { version } = input;
      if (typeof version === "number" && found.version !== version) {
        throw termStale();
      }
      const row = this.checked(shapedTerm(found, input, isShipped));
      const taken = await tx.db.glossaryTerms.findFirst({
        termKey: row.termKey,
      });
      if (taken && taken.id !== found.id) throw termDuplicate(row.term);
      return tx.db.glossaryTerms.update(found._id, row);
    });
  }

  async delete(id: string): Promise<string> {
    const _id = idOrInvalid(id);
    return this.write("", async (tx) => {
      const found = await tx.db.glossaryTerms.findById(_id);
      if (!found) throw termNotFound();
      await tx.db.glossaryTerms.hardDelete(found._id);
      return found.id;
    });
  }

  // "Always translate X as Y": creates the term, or sets that language on it
  // (a term kept as is becomes a translated one). Repeated, it writes nothing.
  async alwaysTranslate(input: CorrectionInput) {
    const { term, sourceLanguage, language, label } = input;
    const changes = {
      keepAsIs: false,
      translations: [{ language, label }],
    };
    return this.write(term, async (tx) => {
      const found = await tx.db.glossaryTerms.findFirst({
        termKey: termKey(term),
      });
      // The same word of another language is another meaning: refused.
      if (found && found.sourceLanguage !== sourceLanguage) {
        throw termDuplicate(found.term);
      }
      const shaped = shapedTerm(
        found ?? null,
        found ? changes : { ...changes, term, sourceLanguage },
        isShipped,
      );
      const row = this.checked(shaped, "translations.0.");
      if (!found) return this.insert(tx, row);
      if (sameTerm(found, row)) return found;
      return tx.db.glossaryTerms.update(found._id, row);
    });
  }

  private checked(
    { row, issues }: { row: TermRow; issues: FieldIssue[] },
    prefix?: string,
  ) {
    if (issues.length === 0) return row;
    throw invalid(
      prefix
        ? issues.map((i) => ({ ...i, path: i.path.replace(prefix, "") }))
        : issues,
    );
  }

  private async insert(tx: GlossaryMongo, row: TermRow) {
    const terms = await tx.db.glossaryTerms.findMany({});
    if (terms.some((t) => t.termKey === row.termKey)) {
      throw termDuplicate(row.term);
    }
    if (terms.length >= MAX_TERMS) throw tooManyTerms(MAX_TERMS);
    return tx.db.glossaryTerms.create(row);
  }

  // A write beaten on the unique index is a duplicate, whatever saw it first.
  private async write<T>(
    term: string,
    work: (tx: GlossaryMongo) => Promise<T>,
  ) {
    try {
      return await writingGlossary(this.mongo, work);
    } catch (error) {
      if (error instanceof ConflictError) throw termDuplicate(term);
      throw error;
    }
  }
}
