import { coreMongo } from "../src/config/db";
import { clientHeader } from "../src/http/csrf";
import { goodReport, type IntakeKit, intakeKit } from "./intake";
import { formsOf } from "./widget-forms";

export const SET_LINK = `mutation($projectId: ID!, $formId: ID!, $active: Boolean!) {
  setFormPublicLink(projectId: $projectId, formId: $formId, active: $active) {
    key active createdAt lastUsedAt
  }
}`;
export const RENEW_LINK = `mutation($projectId: ID!, $formId: ID!) {
  renewFormPublicLink(projectId: $projectId, formId: $formId) { key active }
}`;

export interface Link {
  key: string;
  active: boolean;
}

// A link operation as the UI server makes it: no Origin, the client header.
export async function linkOp(
  kit: IntakeKit,
  id: string,
  variables: Record<string, unknown>,
  headers: Record<string, string | null> = {},
) {
  const { response, body } = await kit.op(id, variables, {
    origin: null,
    [clientHeader]: "pulsarix-ui",
    ...headers,
  });
  return { status: response.status, body };
}

export const setLink = async (kit: IntakeKit, formId: string, active = true) =>
  (
    await kit.asOwner.call<{ setFormPublicLink: Link }>(SET_LINK, {
      projectId: kit.project.id,
      formId,
      active,
    })
  ).setFormPublicLink;

// A kit with a published form of its project and the form's public link.
export async function linkKit(options: Parameters<typeof intakeKit>[0] = {}) {
  const kit = await intakeKit(options);
  const form = await formsOf(kit).published("Report");
  const link = await setLink(kit, form.id);
  return { kit, form, link };
}
export type LinkKit = Awaited<ReturnType<typeof linkKit>>;

export async function challengeOf(kit: IntakeKit, key: string) {
  const { body } = await linkOp(kit, "publicFormChallenge", { key });
  const challenge = body?.data?.["publicFormChallenge"] as { token: string };
  // Difficulty 0: any nonce answers.
  return { token: challenge.token, nonce: "0" };
}

// A submission of the link's form, with a challenge of its own unless given.
export async function sendThrough(
  { kit, form, link }: LinkKit,
  extra: Record<string, unknown> = {},
  captcha?: { token: string; nonce: string },
) {
  return linkOp(kit, "submitPublicForm", {
    key: link.key,
    input: goodReport({ formVersionId: form.published.id, ...extra }),
    captcha: captcha ?? (await challengeOf(kit, link.key)),
  });
}

export const storedKeys = (projectId: string) =>
  coreMongo.db.widgetKeys.raw
    .find()
    .toArray()
    .then((keys) => keys.filter((k) => String(k.projectId) === projectId));
