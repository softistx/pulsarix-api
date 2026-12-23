import type { Resolvers } from "@/generated/graphql/resolvers";
import { i18n } from "../../i18n";
import { pick } from "../../i18n/chain";
import { shippedLanguages } from "../../i18n/shipped";

// Public: a sign-in page offers the languages before anyone is signed in.
export const languagesResolvers: Resolvers = {
  Query: {
    languages: () =>
      shippedLanguages().map(({ code, labels }) => ({
        code,
        label: pick({ en: code, ...labels }, i18n.language()),
      })),
  },
};
