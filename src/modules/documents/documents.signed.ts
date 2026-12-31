// The signed file of one sending: the input checked against the version the
// signer was sent, then the file made and stored.
import { type FieldIssue, invalid } from "../../core/shared/errors";
import { signingFailed } from "./documents.errors";
import {
  drawable,
  type EvidenceContent,
  pictureReadable,
  TextDoesNotFit,
  writeSigned,
} from "./documents.pdf";
import { readFile, writeFile } from "./documents.store";
import type { DocumentField } from "./models";
import { checkValues, readPicture, type ValueInput } from "./rules";

export interface SignatureInput {
  values: readonly ValueInput[];
  consent: boolean;
  // A PNG, as base64.
  signature: string;
}

// Refuses with every problem of the input at once.
export async function checkedSignature(
  fields: readonly DocumentField[],
  input: SignatureInput,
) {
  const { issues, values } = checkValues(
    fields,
    input.values,
    await drawable(),
  );
  if (!input.consent) {
    issues.push({ path: "consent", code: "validation.errors.required" });
  }
  const picture = readPicture(input.signature);
  const bytes = "bytes" in picture ? picture.bytes : null;
  if ("code" in picture) {
    issues.push({ path: "signature", code: picture.code });
  } else if (!(await pictureReadable(picture.bytes))) {
    issues.push({ path: "signature", code: "validation.errors.invalid" });
  }
  if (issues.length > 0 || !bytes) throw invalid(issues);
  return { values, picture: bytes };
}

export interface SignedFile {
  organisationId: string;
  fillableKey: string;
  fields: readonly DocumentField[];
  values: ReadonlyMap<string, string>;
  picture: Uint8Array;
  evidence: (filledSha256: string) => EvidenceContent;
}

// Makes the signed file and stores it under a new key. A text its box cannot
// show is refused at its field; any other failure leaves nothing signed and
// may be tried again. Only the failure's name is logged: a message could hold
// what the signer typed.
export async function storeSignedFile(file: SignedFile) {
  const { organisationId, fields, values, evidence } = file;
  try {
    const fillable = await readFile(organisationId, file.fillableKey);
    const written = await writeSigned({
      fillable,
      fields,
      values,
      signature: file.picture,
      evidence,
    });
    return {
      key: await writeFile(organisationId, written.bytes),
      filledSha256: written.filledSha256,
      sha256: written.sha256,
    };
  } catch (error) {
    if (error instanceof TextDoesNotFit) {
      const issues: FieldIssue[] = error.fieldIds.map((id) => ({
        path: `values.${id}`,
        code: "validation.errors.too-long",
      }));
      throw invalid(issues);
    }
    console.warn(
      "a signed document could not be made",
      error instanceof Error ? error.name : typeof error,
    );
    throw signingFailed();
  }
}
