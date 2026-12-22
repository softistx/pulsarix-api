import { AiError, defineTool } from "@softistx/ai-core";
import { imageResult, MAX_IMAGE_BYTES } from "@softistx/ai-mcp/server";
import { GraphQLError } from "graphql";
import { z } from "zod";
import { env } from "../config/env";
import { requirePermission } from "../core/access";
import type { Context } from "../http/context";
import type { Media } from "../modules/attachments/public";
import { reportFileReader } from "../modules/intake/intake.files.read";
import { serverTicketSecret } from "../modules/intake/intake.secret";
import type { ClientReportFileDocument } from "../modules/intake/models";
import { reportFileOf } from "../modules/intake/services";
import { fileDownloadUrl } from "../modules/intake/utils/file-urls.utils";
import type { McpContextOf, McpRunContext } from "./mcp.executor";

const IMAGE_TYPES = ["image/webp", "image/png", "image/jpeg", "image/gif"];

type Rendition = "full" | "preview";
type Found = { bytes: Uint8Array; type: string } | null;

// What `report_file` answers for one file: the wanted rendition as a picture
// when it is one within the cap, else the other rendition (a picture with no
// thumbnail is read in full; a full picture over the cap falls back to its
// thumbnail), else the signed download link as text.
export async function answerWith(input: {
  file: Pick<ClientReportFileDocument, "fileName" | "mime" | "previewKey">;
  wanted: Rendition;
  picture: (rendition: Rendition) => Promise<Found>;
  link: (rendition: Rendition) => string;
}) {
  const { file, wanted, picture, link } = input;
  const note = (text: string) => `${file.fileName} (${file.mime}): ${text}`;
  const order: Rendition[] =
    wanted === "full" ? ["full", "preview"] : ["preview", "full"];
  for (const rendition of order) {
    if (rendition === "preview" && !file.previewKey) continue;
    const found = await picture(rendition);
    if (found) {
      return imageResult({
        data: found.bytes,
        mimeType: found.type as "image/webp",
        text: note(rendition === "preview" ? "preview (256 px)" : "full size"),
      });
    }
  }
  const asLink =
    file.mime === "application/pdf" || !file.previewKey ? "full" : wanted;
  return note(
    `no inline picture; download it from ${link(asLink)} (valid 10 minutes, share it with nobody)`,
  );
}

// `report_file`: a report's attachment as a picture in the tool result, for a
// client that has no shell and no fetch. It reads as `ClientReport.files` does
// (`issue:write`, the viewer's organisation, quarantined files included) and
// gives the bytes through the same reader as the signed download link. A file
// that is not a picture, or is over the 5 MiB cap, answers its `downloadUrl`.
export function reportFileTool(deps: {
  media: Media;
  contextOf: McpContextOf;
}) {
  const read = reportFileReader(deps.media);
  return defineTool<
    z.ZodObject<{
      reportId: z.ZodString;
      fileId: z.ZodString;
      size: z.ZodOptional<z.ZodEnum<{ preview: "preview"; full: "full" }>>;
    }>,
    undefined,
    McpRunContext
  >({
    name: "report_file",
    description:
      "Returns an attachment of a client report (ids from `clientReport { files { id } }`): a screenshot comes back as an image, `size` `preview` (default, a 256 px thumbnail) or `full`. A PDF or an oversized file answers its download link as text.",
    input: z.object({
      reportId: z.string().describe("The client report's id."),
      fileId: z.string().describe("The file's id, from the report's files."),
      size: z.enum(["preview", "full"]).optional(),
    }),
    annotations: { readOnlyHint: true },
    execute: async ({ reportId, fileId, size }, tool) => {
      const { viewer, request, ip } = tool.context;
      const ctx = {
        ...deps.contextOf(request, viewer, ip),
        viewer,
        request,
        ip,
      } as unknown as Context;
      try {
        const { mongo, tenant } = await requirePermission(ctx, "issue:write");
        const file = await reportFileOf(mongo, reportId, fileId);
        const organisationId = tenant._id.toHexString();
        const link = (rendition: Rendition) =>
          fileDownloadUrl(file, rendition, {
            organisationId,
            origin: env.UI_ORIGIN,
            secret: serverTicketSecret(),
          });
        const key = file.storageKey ?? "";
        // A rendition's bytes when it is a picture within the cap.
        const picture = async (rendition: Rendition): Promise<Found> => {
          const answer = await read(request, {
            organisationId,
            key,
            size:
              rendition === "preview"
                ? "256"
                : file.mime === "application/pdf"
                  ? "file"
                  : "full",
          });
          if (!answer.ok) return null;
          const type = (answer.headers.get("content-type") ?? "")
            .split(";")[0]
            ?.trim()
            .toLowerCase();
          if (!type || !IMAGE_TYPES.includes(type)) return null;
          const bytes = new Uint8Array(await answer.arrayBuffer());
          return bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES
            ? { bytes, type }
            : null;
        };
        return answerWith({
          file,
          wanted: size ?? "preview",
          picture,
          link,
        });
      } catch (error) {
        if (error instanceof GraphQLError) {
          const code = String(error.extensions["code"] ?? "TOOL_FAILED");
          throw new AiError("TOOL_FAILED", code, { details: [{ code }] });
        }
        throw error;
      }
    },
  });
}
