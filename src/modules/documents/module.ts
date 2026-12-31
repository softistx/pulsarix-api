import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import sendingsTypeDefs from "./graphql/sendings.graphqls" with {
  type: "text",
};
import documentsTypeDefs from "./graphql/templates.graphqls" with {
  type: "text",
};
import {
  documentEvents,
  documentSendings,
  documentTemplates,
  documentTemplateVersions,
} from "./models";
import { documentsResolvers } from "./resolvers";

// PDF documents to fill and sign: an organisation's templates and their
// published versions, their files under /media/documents, and their sendings to
// people outside it. It owns no
// permission: everything here asks for `organisation:manage`.
export const documentsModule = defineModule({
  name: "documents",
  dependsOn: ["access", "organisations", "attachments", "forms"],
  collections: {
    documentTemplates,
    documentTemplateVersions,
    documentSendings,
    documentEvents,
  },
  typeDefs: [documentsTypeDefs, sendingsTypeDefs],
  resolvers: documentsResolvers as never,
  codes: defineCodes("documents", [
    "not-found",
    "stale-version",
    "archived",
    "too-many",
    "signature-required",
    "too-many-fields",
    "file-not-found",
    "too-large",
    "unreadable",
    "encrypted",
    "already-signed",
    "too-many-pages",
    "not-published",
    "sending-not-found",
    "sending-closed",
    "link-not-found",
    "link-closed",
    "origin-not-allowed",
    "signing-failed",
    "unsupported-characters",
  ]),
});
