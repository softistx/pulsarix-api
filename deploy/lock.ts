/** The host's deploy lock: one app's deploy builds and starts at a time on the VPS. */

export const LOCK = "/var/lock/softistx-deploy.lock";
/** flock's exit code when the lock stayed taken for the whole wait. */
export const LOCK_BUSY = 75;

/**
 * The command that reruns this script under the lock, or undefined when the run
 * goes ahead as it is: it already holds it (SOFTISTX_DEPLOY_LOCKED), it writes
 * nothing (--dry-run), or the machine has no `flock` (a laptop).
 */
export function lockedCommand(run: {
  argv: string[];
  env: Record<string, string | undefined>;
  execPath: string;
  flock: string | null;
}): string[] | undefined {
  if (run.env["SOFTISTX_DEPLOY_LOCKED"]) return undefined;
  if (run.argv.includes("--dry-run") || !run.flock) return undefined;
  return [
    run.flock,
    "-w",
    "900",
    "-E",
    `${LOCK_BUSY}`,
    LOCK,
    run.execPath,
    ...run.argv.slice(1),
  ];
}
