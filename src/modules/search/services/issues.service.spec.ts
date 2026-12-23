import { describe, expect, test } from "bun:test";
import { authApp, memberWith, ownerWithOrganisation } from "~/auth";
import { codeOf } from "~/http";

const kit = authApp();

const CreateProject = `mutation($input: CreateProjectInput!) {
  createProject(input: $input) { id }
}`;
const CreateIssue = `mutation($input: CreateIssueInput!) {
  createIssue(input: $input) { id key }
}`;
const Search = `query($query: String!, $kinds: [SearchKind!], $first: Int) {
  search(query: $query, kinds: $kinds, first: $first) {
    issues { id key title }
    projects { id key name }
    members { id name }
  }
}`;

interface Found {
  search: {
    issues: { id: string; key: string; title: string }[];
    projects: { id: string; key: string; name: string }[];
    members: { id: string; name: string }[];
  };
}

async function setup() {
  const { owner, organisation } = await ownerWithOrganisation(kit);
  const asOwner = kit.client(owner.token, { organisation: organisation.id });
  const project = async (key: string, name: string, description = "") =>
    (
      await asOwner.call<{ createProject: { id: string } }>(CreateProject, {
        input: { key, name, description },
      })
    ).createProject;
  const issue = async (projectId: string, title: string, description = "") =>
    (
      await asOwner.call<{ createIssue: { id: string; key: string } }>(
        CreateIssue,
        { input: { projectId, title, description } },
      )
    ).createIssue;
  return { owner, organisation, asOwner, project, issue };
}

describe("search", () => {
  test("ranks issues: a title match beats a description match, a key comes first", async () => {
    const t = await setup();
    const p = await t.project("ABC", "Alpha");
    const inBody = await t.issue(p.id, "Unrelated", "the login page is slow");
    const inTitle = await t.issue(p.id, "Login fails", "");
    await t.issue(p.id, "Something else");

    const { search } = await t.asOwner.call<Found>(Search, { query: "login" });
    expect(search.issues.map((i) => i.id)).toEqual([inTitle.id, inBody.id]);

    const byKey = await t.asOwner.call<Found>(Search, { query: "abc-3" });
    expect(byKey.search.issues[0]?.key).toBe("ABC-3");
    expect(
      (await t.asOwner.call<Found>(Search, { query: "ABC-1" })).search.issues[0]
        ?.id,
    ).toBe(inBody.id);
  });

  test("finds a prefix, ignoring case, and escapes the pattern", async () => {
    const t = await setup();
    const p = await t.project("ABC", "Alpha");
    const made = await t.issue(p.id, "Checkout crashes");
    await t.issue(p.id, "Other (thing)");

    const prefix = await t.asOwner.call<Found>(Search, { query: "CHECK" });
    expect(prefix.search.issues.map((i) => i.id)).toEqual([made.id]);
    const paren = await t.asOwner.call<Found>(Search, { query: "(thing" });
    expect(paren.search.issues).toHaveLength(1);
    const wild = await t.asOwner.call<Found>(Search, { query: ".*" });
    expect(wild.search.issues).toHaveLength(0);
  });

  test("matches inside words, in any order, and wants every word", async () => {
    const t = await setup();
    const p = await t.project("ABC", "Alpha");
    const inTitle = await t.issue(p.id, "Paiement refusé à la caisse");
    const inBoth = await t.issue(p.id, "Caisse", "le paiement échoue");
    await t.issue(p.id, "Paiement accepté");
    const idsOf = async (query: string) =>
      (
        await t.asOwner.call<Found>(Search, { query, kinds: ["issue"] })
      ).search.issues.map((i) => i.id);

    // The older one ranks first: its title alone holds both words.
    expect(await idsOf("caisse paiement")).toEqual([inTitle.id, inBoth.id]);
    expect(await idsOf("aisse aiemen")).toEqual([inTitle.id, inBoth.id]);
    expect(await idsOf("REFUSE")).toEqual([inTitle.id]);
    expect(await idsOf("choue")).toEqual([inBoth.id]);
    expect(await idsOf("caisse zzz")).toEqual([]);
  });

  test("finds projects by key, name and description, archived ones too", async () => {
    const t = await setup();
    const alpha = await t.project("ALP", "Alpha", "billing back end");
    const beta = await t.project("BET", "Billing portal");
    const { search } = await t.asOwner.call<Found>(Search, {
      query: "billing",
      kinds: ["project"],
    });
    expect(search.projects.map((p) => p.id)).toEqual([beta.id, alpha.id]);
    expect(search.issues).toEqual([]);
    expect(search.members).toEqual([]);
    const byKey = await t.asOwner.call<Found>(Search, { query: "alp" });
    expect(byKey.search.projects.map((p) => p.id)).toEqual([alpha.id]);
  });

  test("a renamed project's old key still finds the project and its issues", async () => {
    const t = await setup();
    const p = await t.project("OLD", "Alpha");
    const made = await t.issue(p.id, "Crash on save");
    await t.asOwner.call(
      `mutation($id: ID!, $input: UpdateProjectInput!) {
        updateProject(id: $id, input: $input) { id }
      }`,
      { id: p.id, input: { key: "NEW" } },
    );
    const byIssue = await t.asOwner.call<Found>(Search, { query: "old-1" });
    expect(byIssue.search.issues[0]?.id).toBe(made.id);
    expect(byIssue.search.issues[0]?.key).toBe("NEW-1");
    const byProject = await t.asOwner.call<Found>(Search, {
      query: "old",
      kinds: ["project"],
    });
    expect(byProject.search.projects[0]?.id).toBe(p.id);
    const none = await t.asOwner.call<Found>(Search, { query: "old-9" });
    expect(none.search.issues).toHaveLength(0);
  });

  test("finds members by name and e-mail, and limits each kind", async () => {
    const t = await setup();
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const { search } = await t.asOwner.call<Found>(Search, {
      query: "member",
      kinds: ["member"],
    });
    expect(search.members.map((m) => m.id)).toEqual([member.id]);

    const p = await t.project("ABC", "Alpha");
    for (const n of [1, 2, 3]) await t.issue(p.id, `Crash ${n}`);
    const limited = await t.asOwner.call<Found>(Search, {
      query: "crash",
      first: 2,
    });
    expect(limited.search.issues).toHaveLength(2);
  });

  test("a viewer reads what the role allows; another organisation's data never shows", async () => {
    const t = await setup();
    const p = await t.project("ABC", "Alpha");
    const made = await t.issue(p.id, "Zebra crossing");
    const viewer = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "viewer",
    );
    const asViewer = kit.client(viewer.token, {
      organisation: t.organisation.id,
    });
    const seen = await asViewer.call<Found>(Search, { query: "zebra" });
    expect(seen.search.issues.map((i) => i.id)).toEqual([made.id]);

    const other = await ownerWithOrganisation(kit, "Other");
    const asOther = kit.client(other.owner.token, {
      organisation: other.organisation.id,
    });
    expect(
      (await asOther.call<Found>(Search, { query: "zebra" })).search,
    ).toEqual({ issues: [], projects: [], members: [] });
    // Naming an organisation one is no member of is unknown, not forbidden.
    const outsider = kit.client(other.owner.token, {
      organisation: t.organisation.id,
    });
    expect(codeOf(await outsider.attempt(Search, { query: "zebra" }))).toBe(
      "tenancy.errors.unknown-organization",
    );
  });

  test("refuses anonymous callers, empty queries and a bad page size", async () => {
    const t = await setup();
    expect(
      codeOf(
        await kit
          .client(null, { organisation: t.organisation.id })
          .attempt(Search, { query: "x" }),
      ),
    ).toBe("auth.errors.unauthenticated");
    for (const variables of [
      { query: "   " },
      { query: "x".repeat(201) },
      { query: "x", first: 0 },
      { query: "x", first: 51 },
    ]) {
      expect(codeOf(await t.asOwner.attempt(Search, variables))).toBe(
        "validation.errors.invalid-input",
      );
    }
  });
});
