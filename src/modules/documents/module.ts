import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import documentsTypeDefs from "./documents.graphqls" with { type: "text" };
import { documentTemplates, documentTemplateVersions } from "./documents.model";
import { documentsResolvers } from "./documents.resolver";

// PDF documents to fill and sign: an organisation's templates and their
// published versions, their files under /media/documents. It owns no
// permission: everything here asks for `organisation:manage`.
export const documentsModule = defineModule({
  name: "documents",
  dependsOn: ["access", "organisations", "attachments"],
  collections: { documentTemplates, documentTemplateVersions },
  typeDefs: [documentsTypeDefs],
  resolvers: documentsResolvers as never,
  codes: defineCodes("documents", [
    "not-found",
    "stale-version",
    "archived",
    "too-many",
    "signature-required",
    "file-not-found",
    "too-large",
    "unreadable",
    "encrypted",
    "already-signed",
    "too-many-pages",
  ]),
});
