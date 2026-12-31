import {
  degrees,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
} from "pdf-lib";

// PDFs the documents specs generate, so no real document lives in the
// repository.
export interface PageShape {
  rotate?: 0 | 90 | 180 | 270;
  crop?: { x: number; y: number; width: number; height: number };
  size?: [number, number];
}

const PAGE: [number, number] = [200, 400];

export async function plainPdf(
  pages: readonly PageShape[] = [{}],
): Promise<Uint8Array<ArrayBuffer>> {
  const document = await PDFDocument.create();
  for (const { rotate = 0, crop, size = PAGE } of pages) {
    const page = document.addPage(size);
    page.setRotation(degrees(rotate));
    if (crop) page.setCropBox(crop.x, crop.y, crop.width, crop.height);
  }
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}

export const pagesPdf = (count: number) =>
  plainPdf(Array.from({ length: count }, () => ({})));

// A file that carries an applied signature: a dictionary with a ByteRange.
export async function signedPdf() {
  const document = await PDFDocument.create();
  document.addPage([200, 400]);
  document.context.register(
    document.context.obj({ Type: "Sig", ByteRange: [0, 10, 20, 10] }),
  );
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}

// A source that already has a form of its own.
export async function formPdf() {
  const document = await PDFDocument.create();
  const page = document.addPage([200, 400]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const field = document.getForm().createTextField("existing");
  field.setText("already there");
  field.addToPage(page, { x: 10, y: 10, width: 100, height: 20, font });
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}

// pdf-lib writes no encryption: a minimal file whose trailer names a security
// handler, which is what makes a PDF encrypted.
export function encryptedPdf(): Uint8Array<ArrayBuffer> {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] >>",
    "<< /Filter /Standard /V 1 /R 2 /P -4 /O (o) /U (u) >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

export const damagedPdf = () =>
  new TextEncoder().encode("this is not a PDF at all");

// A one-page PDF of about `bytes`, for the size limits.
export async function heavyPdf(bytes: number) {
  const document = await PDFDocument.create();
  document.addPage([200, 400]);
  const { context } = document;
  const padding = new Uint8Array(bytes).fill(32);
  const stream = PDFRawStream.of(
    context.obj({ Length: padding.length }),
    padding,
  );
  document.catalog.set(PDFName.of("Padding"), context.register(stream));
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}
