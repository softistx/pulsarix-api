import type { Notice, Render, RenderContext } from "@softistx/notify";
import { say } from "../../i18n/say";
import type { NotificationKind } from "./notifications.model";
import type { Directory } from "./notifications.recipients";
import { type NoticeData, subjectOf } from "./notifications.utils";

type Words = Parameters<typeof say>[2];

// A link of a mail or a push names the organisation, so that it opens there.
const inOrganisation = (path: string, organisationId: string) =>
  `${path}?org=${encodeURIComponent(organisationId)}`;

const nameOf = async (directory: Directory, id: string) =>
  (await directory.accounts([id])).get(id)?.name;

// The head of a grouped mail or of the daily digest, and a push that says
// only how many notices wait.
async function summary(
  directory: Directory,
  notice: Notice,
  { locale, channel, preview, count = 1 }: RenderContext,
) {
  const organisation =
    (await directory.organisationName(notice.iss)) ?? "pulsarix";
  const t = (key: string, values: Words = {}) =>
    say(`mail.digest.${key}`, locale, values);
  const title = t("subject", { count, organisation });
  const href = inOrganisation("/inbox", notice.iss);
  if (channel !== "mail" || !preview) {
    return { title, body: organisation, href };
  }
  const name = (await nameOf(directory, notice.sub)) ?? "";
  const body = `${t("hello", { name })} ${t("intro", { organisation })}`;
  return { title, body, href };
}

// The words of a pushed or mailed notice. The mail around them (its list, its
// escaping) is @softistx/notify's.
export function deliveryRender(directory: Directory): Render<NotificationKind> {
  return async (notice, context) => {
    const { locale, channel, preview, kind, count } = context;
    if (kind === "digest" || count !== undefined || !preview) {
      return summary(directory, notice, context);
    }
    const data = notice.data as NoticeData;
    const subject = subjectOf(data);
    const actor = data.reportId
      ? ""
      : ((await nameOf(directory, data.actorId)) ??
        say(
          channel === "mail" ? "mail.digest.someone" : "notice.someone",
          locale,
        ));
    const href = inOrganisation(subject.href, notice.iss);
    const values = { actor, ...subject.values };
    if (channel !== "mail") {
      return {
        title: say(`notice.title.${notice.type}`, locale, values),
        body: subject.title,
        href,
      };
    }
    return {
      title: say(`mail.digest.line.${notice.type}`, locale, values),
      body: (await directory.organisationName(notice.iss)) ?? "pulsarix",
      href,
    };
  };
}
