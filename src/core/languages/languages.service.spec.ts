import { afterAll, describe, expect, test } from "bun:test";
import { coreMongo } from "../../config/db";
import { LanguagesService } from "./languages.service";

const service = new LanguagesService(coreMongo);
const read = () => coreMongo.db.languages.findFirst({ _id: "es" });

afterAll(async () => {
  await coreMongo.db.languages.deleteMany({ _id: { $exists: true } });
});

describe("LanguagesService.change", () => {
  test("adds, renames, retires and brings back a language", async () => {
    const labels = { en: "Spanish" };
    await service.change({ action: "add", code: "es", labels, order: 4 });
    expect(await read()).toMatchObject({ labels, order: 4, retiredAt: null });
    await service.change({ action: "retire", code: "es" });
    expect((await read())?.retiredAt).toBeInstanceOf(Date);
    const renamed = { en: "Castilian" };
    await service.change({ action: "add", code: "es", labels: renamed });
    expect(await read()).toMatchObject({
      labels: renamed,
      order: 4,
      retiredAt: null,
    });
  });

  test("retiring an unknown one is refused", async () => {
    const attempt = service.change({ action: "retire", code: "de" });
    await expect(attempt).rejects.toThrow(/not a language/);
  });
});
