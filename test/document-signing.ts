import { expect } from "bun:test";
import {
  deliver,
  type SendingsWorld,
  send,
  signerAsks,
} from "./document-sendings";
import { png } from "./media";

// A sending with fields to fill beside its signature, and the signer's answer.
const fields = [
  { id: "name", kind: "text", label: "Name", y: 0.1 },
  { id: "agree", kind: "checkbox", label: "Agree", y: 0.3 },
].map((f) => ({
  page: 0,
  x: 0.1,
  width: 0.6,
  height: 0.06,
  required: true,
  ...f,
}));

export const signatureInput = (over: Record<string, unknown> = {}) => ({
  values: [
    { fieldId: "name", value: "Ada Lovelace" },
    { fieldId: "agree", value: "true" },
  ],
  consent: true,
  signature: Buffer.from(png(300, 100)).toString("base64"),
  ...over,
});

export async function linkedSending(world: SendingsWorld) {
  const sending = await send(world, "fr", fields);
  const { token } = await deliver(world, sending.id);
  return { sending, token };
}

export const sign = (
  world: SendingsWorld,
  token: string,
  over?: Record<string, unknown>,
) => signerAsks(world, "sign", { token, input: signatureInput(over) });

export const sha256 = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

export const download = async (response: Response) => {
  expect(response.status).toBe(200);
  return new Uint8Array(await response.arrayBuffer());
};
