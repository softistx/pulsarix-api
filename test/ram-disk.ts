import { mkdirSync, readdirSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The test server's data on a RAM disk, on macOS only. mongod flushes every
// collection's and index's file to the platter when it creates it (F_FULLFSYNC,
// which no option turns off), so an organisation with one project took 1.5 s
// there against 0.2 s in memory. On Linux the same flush is cheap: CI keeps the
// library's temporary folder.

const PREFIX = "pulsarix-api-mongo-";
/** In 512-byte sectors: 6 GiB at most, taken from memory only as files are written. */
const SECTORS = (6 * 1024 ** 3) / 512;

export type RamDisk = { path: string; detach(): void };

/** Mounts a RAM disk for this process, or null where there is none to have (the caller keeps its default). */
export function mountRamDisk(): RamDisk | null {
  if (process.platform !== "darwin") return null;
  detachAbandoned();
  const device = run("hdiutil", "attach", "-nomount", `ram://${SECTORS}`);
  if (!device) return null;
  const path = join(tmpdir(), `${PREFIX}${process.pid}`);
  mkdirSync(path, { recursive: true });
  const disk = { path, detach: () => detach(device, path) };
  // `nobrowse`: no icon appears in the Finder.
  const mounted =
    run("newfs_hfs", device.replace("/dev/", "/dev/r")) !== null &&
    run("mount", "-t", "hfs", "-o", "nobrowse", device, path) !== null;
  if (mounted) return disk;
  disk.detach();
  return null;
}

function detach(device: string, path: string): void {
  // hdiutil will not eject a volume mounted by hand: unmount it first.
  run("umount", "-f", device);
  run("hdiutil", "detach", device, "-force");
  removeFolder(path);
}

/** A folder still mounted, or not empty, stays for the next run; it fails no spec. */
function removeFolder(path: string): void {
  try {
    rmdirSync(path);
  } catch {}
}

/** Gives back the disks of runs that were killed before their `afterAll`. */
function detachAbandoned(): void {
  const mounts = run("mount") ?? "";
  for (const name of readdirSync(tmpdir())) {
    if (!name.startsWith(PREFIX)) continue;
    if (alive(Number(name.slice(PREFIX.length)))) continue;
    const line = mounts.split("\n").find((l) => l.includes(`/${name} (`));
    const device = line?.split(" on ")[0];
    if (device) detach(device, join(tmpdir(), name));
    else removeFolder(join(tmpdir(), name));
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The command's output, or null when it failed. */
function run(...command: string[]): string | null {
  const { success, stdout } = Bun.spawnSync(command, { stderr: "ignore" });
  return success ? stdout.toString().trim() : null;
}
