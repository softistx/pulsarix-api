/** The deploy scripts' command-line helpers: a flag's value and a clean exit. */

/** A flag's value (`--env file`), or undefined. Exits on a flag with no value. */
export function flagValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--"))
    fail(`${name} needs a value`);
  return value;
}

export function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}
