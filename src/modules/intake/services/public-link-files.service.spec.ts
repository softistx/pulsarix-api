import { describe, expect, test } from "bun:test";

import { linkKit, sendThrough, setLink } from "~/public-link";
import {
  declared,
  media,
  shot,
  slots,
  type Ticket,
  useMediaS3,
} from "~/uploads";
import { clientHeader } from "../../../http/csrf";

useMediaS3();

// The UI server's PUT of a link's file: no Origin, the client header.
const putFile = (
  at: Awaited<ReturnType<typeof linkKit>>,
  { slot, ticket }: Ticket,
  headers: Record<string, string> = {},
) =>
  at.kit.kit.app.fetch(
    new Request(`https://api.pulsarix.test/public/media/report-files/${slot}`, {
      method: "PUT",
      headers: {
        "x-pulsarix-ticket": ticket,
        "content-type": "image/png",
        "content-length": String(shot.length),
        [clientHeader]: "pulsarix-ui",
        ...headers,
      },
      body: shot,
    }),
  );

const filed = async () => {
  const at = await linkKit({ media });
  const sent = await sendThrough(at, { files: [declared(shot)] });
  const data = sent.body?.data?.["submitPublicForm"] as { files: Ticket[] };
  return { at, ticket: data.files[0] as Ticket };
};

describe("a public link's files", () => {
  test("arrive by the UI server's PUT, without any allowed origin", async () => {
    const { at, ticket } = await filed();
    const answer = await putFile(at, ticket);
    expect(answer.status).toBeLessThan(300);
    const [stored] = await (await slots(at.kit)).findMany({});
    expect(stored?.["state"]).not.toBe("pending");
  });

  test("are refused from a browser", async () => {
    const { at, ticket } = await filed();
    const answer = await putFile(at, ticket, { origin: at.kit.site });
    expect(answer.status).toBe(403);
  });

  test("still arrive once the link is turned off", async () => {
    const { at, ticket } = await filed();
    await setLink(at.kit, at.form.id, false);
    expect((await putFile(at, ticket)).status).toBeLessThan(300);
  });
});
