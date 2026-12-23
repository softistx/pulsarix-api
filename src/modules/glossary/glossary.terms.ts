import type { GlossaryMongo } from "./glossary.mongo";
import { type GlossaryRequest, relevantEntries } from "./glossary.rules";

// The organisation's entries that matter to one translation call.
export async function glossaryFor(
  mongo: GlossaryMongo,
  request: GlossaryRequest,
) {
  const terms = await mongo.db.glossaryTerms.findMany({
    filter: { sourceLanguage: request.from },
    sort: { termKey: 1 },
  });
  return relevantEntries(terms, request);
}
