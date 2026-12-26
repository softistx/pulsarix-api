import { searchKey } from "@softistx/mongo/search";

const MAX = 100;

const suffixed = (name: string, suffix: string) =>
  `${name.slice(0, MAX - suffix.length).trimEnd()}${suffix}`;

// The names the forms take in the organisation: those that share one, across
// projects, each get their project's name appended.
export function organisationNames(
  forms: readonly { name: string; project: string }[],
  takenKeys: readonly string[],
): { name: string; nameKey: string }[] {
  const counts = new Map<string, number>();
  for (const form of forms) {
    const key = searchKey(form.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const taken = new Set(takenKeys);
  const shared = (name: string) =>
    (counts.get(searchKey(name)) ?? 0) > 1 ||
    takenKeys.includes(searchKey(name));
  // The names kept as they are come first: a suffixed one never takes them.
  for (const form of forms) {
    if (!shared(form.name)) taken.add(searchKey(form.name));
  }
  return forms.map((form) => {
    if (!shared(form.name)) {
      return { name: form.name, nameKey: searchKey(form.name) };
    }
    const label = form.project.slice(0, 40).trimEnd();
    let name = suffixed(form.name, ` (${label})`);
    for (let n = 2; taken.has(searchKey(name)); n++) {
      name = suffixed(form.name, ` (${label} ${n})`);
    }
    taken.add(searchKey(name));
    return { name, nameKey: searchKey(name) };
  });
}
