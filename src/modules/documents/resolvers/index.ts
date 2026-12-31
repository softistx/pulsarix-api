import { mergeResolvers } from "@graphql-tools/merge";
import { sendingsResolvers } from "./sendings.resolver";
import { templatesResolvers } from "./templates.resolver";

export const documentsResolvers = mergeResolvers([
  templatesResolvers,
  sendingsResolvers,
]);
