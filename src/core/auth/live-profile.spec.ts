import { describe, expect, test } from "bun:test";
import { liveProfiles, type ProfileSource } from "./live-profile";

const remote = (name: string) => ({
  name,
  givenName: null,
  familyName: null,
  locale: "fr",
  picture: null,
});

function counting(reply: (id: string) => ReturnType<ProfileSource>) {
  const asked: string[] = [];
  const source: ProfileSource = async ({ id }) => {
    asked.push(id);
    return reply(id);
  };
  return { asked, source: () => source };
}

describe("liveProfiles", () => {
  test("reads once per sub within the delay, then again", async () => {
    let clock = 0;
    const { asked, source } = counting(async () => remote("Ada"));
    const profiles = liveProfiles(source, { now: () => clock });
    expect((await profiles.profile("a"))?.name).toBe("Ada");
    clock = 299_000;
    await profiles.profile("a");
    expect(asked).toEqual(["a"]);
    clock = 301_000;
    await profiles.profile("a");
    expect(asked).toEqual(["a", "a"]);
  });

  test("forgetProfile makes the next read go to Clavix", async () => {
    const { asked, source } = counting(async () => remote("Ada"));
    const profiles = liveProfiles(source);
    await profiles.profile("a");
    profiles.forgetProfile("a");
    await profiles.profile("a");
    expect(asked).toEqual(["a", "a"]);
  });

  test("a failure is null and never cached; an unknown sub is null", async () => {
    let down = true;
    const { asked, source } = counting(async (id) => {
      if (id === "gone") return null;
      if (down) throw new Error("down");
      return remote("Ada");
    });
    const profiles = liveProfiles(source);
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(await profiles.profile("a")).toBeNull();
    } finally {
      console.warn = warn;
    }
    down = false;
    expect((await profiles.profile("a"))?.name).toBe("Ada");
    expect(await profiles.profile("gone")).toBeNull();
    expect(asked).toEqual(["a", "a", "gone"]);
  });

  test("profiles reads each distinct sub once and leaves out the unknown", async () => {
    const { asked, source } = counting(async (id) =>
      id === "gone" ? null : remote(id),
    );
    const found = await liveProfiles(source).profiles(["a", "b", "a", "gone"]);
    expect([...found.keys()].sort()).toEqual(["a", "b"]);
    expect(asked.sort()).toEqual(["a", "b", "gone"]);
  });

  test("a source that throws at once is not cached", async () => {
    let calls = 0;
    const profiles = liveProfiles(() => {
      calls += 1;
      if (calls === 1) throw new Error("unconfigured");
      return async () => remote("Ada");
    });
    expect(await profiles.profile("a")).toBeNull();
    expect((await profiles.profile("a"))?.name).toBe("Ada");
  });
});
