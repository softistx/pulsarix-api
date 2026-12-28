#!/usr/bin/env bun
/**
 * Deploys the pulsarix-api staging stack on this machine, by hand and
 * idempotently: git pull the checkout, build the images here (there is no
 * registry), `up --wait` until every service is healthy. A rerun with nothing
 * changed pulls nothing, rebuilds from cache and recreates no container; only
 * the health wait does work (with --ui, a standby UI also starts and goes). Migrations are not a step: the API creates each
 * database's validators and indexes on first use (MONGO_AUTO_SYNC).
 *
 * On a host with `flock` the run takes /var/lock/softistx-deploy.lock itself,
 * waiting up to 900 s: do not wrap it in another `flock` on that file.
 *
 *   bun deploy/deploy.ts [--env deploy/.env] [--prefix staging]
 *                        [--no-pull] [--ui] [--widget]
 *                        [--widget-rollback [<release>]] [--backup]
 *                        [--timeout 300] [--dry-run]
 *
 *   --env      the stack's env file (default deploy/.env); it must exist and be
 *              mode 600, or the script refuses to run
 *   --prefix   STACK_PREFIX, overriding the file (a second stack)
 *   --no-pull  skip `git pull` (a checkout on a feature branch)
 *   --ui       also build and start pulsarix-ui (compose profile `ui`); refused
 *              without the captcha secret file (docs/deployment.md). When a
 *              UI already runs, a standby container of the new image serves
 *              while it is replaced (standby.ts)
 *   --widget   deploy the widget bundle only (no stack step): pull and install
 *              pulsarix-widget, build it in a scratch copy, copy the result into
 *              the served `dist` in place (the UI container's bind mount keeps
 *              working: no restart, no 404 window), then check
 *              /widget/v1/loader.js answers through the container. The build
 *              runs with REQUIRE_ICONS=1 and ICON_SPRITES_DIR (default: the
 *              pulsarix-ui checkout beside this one, public/assets/icons/sprites;
 *              override with the ICON_SPRITES_DIR environment variable, read
 *              from the process environment, not from deploy/.env; a relative
 *              path resolves against the API checkout). The deploy refuses
 *              when that directory is missing, even for a widget with no
 *              sheet, since the stack already needs the UI checkout. When the build
 *              wrote icons/duotone.svg, /widget/v1/icons/duotone.svg must answer
 *              200 too (older widgets have no sheet: not checked)
 *              Each widget deploy also snapshots its build in
 *              <widget checkout>/releases/<id> (the last 5 are kept, the live one
 *              always), then smoke-tests the PUBLIC https://UI_HOSTNAME/widget/v1/loader.js
 *              and the bundle it names (a unique ?smoke= query defeats Cloudflare's
 *              cache of a 404): 200, a JavaScript content type, the PulsarixWidget
 *              marker. On failure it rolls back to the previous release by itself,
 *              drops the failed one and exits 1
 *   --widget-rollback [<release>]
 *              restore the previous widget release, or the named one (its full id
 *              or its bundle hash, see the releases directory), by copying it into
 *              `dist` in place (no restart), then smoke-test it. Takes only --env,
 *              --prefix and --dry-run
 *   --backup   also build and start the backup (compose profile `backup`) and
 *              require MONGO_BACKUP_PASSWORD; BACKUP_ENABLED=true in the env
 *              file does the same on every stack deploy. With the four
 *              BACKUP_S3_* set the dumps are copied offsite, with none of them
 *              they stay on this host; some of them is refused. Without it the
 *              backup is off and nothing about it is required
 *   --dry-run  print the plan and what the env file lacks, then stop: no git,
 *              no docker, no network, nothing written. Exit 1
 *              when the env file has problems, so it doubles as a preflight
 *
 * The backup service (nightly dump, offsite copy when a bucket is set) is
 * opt-in: with --backup or BACKUP_ENABLED=true its settings are checked before
 * anything is built and one line says where the copies go; without it one line
 * says the backup is off. restore.ts and restore-drill.ts bring data back and
 * prove a dump restores.
 */

import { existsSync } from "node:fs";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { $ } from "bun";
import { backupEnabled, backupLine, backupMode } from "./backup";
import {
  API_ROOT,
  anthropicKeyChownArgs,
  anthropicKeyExists,
  bumailKeyChownArgs,
  bumailKeyExists,
  captchaSecretChownArgs,
  captchaSecretProblem,
  DEPLOY_DIR,
  ensureReadToken,
  fail,
  flagValue,
  loadStack,
  parseEnv,
  pushKeysChownArgs,
  pushKeysExist,
  resolvePrefix,
  uiContext,
} from "./lib";
import { LOCK, LOCK_BUSY, lockedCommand } from "./lock";
import {
  BACKUP_OFF_LINE,
  deploySteps,
  envProblems,
  renderPlan,
  staleImages,
} from "./plan";
import { rollout } from "./rollout";
import {
  expectsIconSheet,
  ICON_SHEET,
  iconSpritesDir,
  manifestWidget,
  planWidgetSync,
  widgetPaths,
} from "./widget";
import {
  isReleaseId,
  pickRollbackTarget,
  pruneReleases,
  releaseId,
  releasesDir,
  smokeTest,
} from "./widget-releases";

const args = Bun.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  // The usage is this file's header comment.
  const src = await Bun.file(import.meta.path).text();
  const header = src.slice(src.indexOf("/**") + 3, src.indexOf("*/"));
  console.log(header.replace(/^ \* ?/gm, "").trim());
  process.exit(0);
}
const known = new Set([
  "--env",
  "--prefix",
  "--no-pull",
  "--ui",
  "--widget",
  "--widget-rollback",
  "--backup",
  "--timeout",
  "--dry-run",
]);
for (const a of args) {
  if (a.startsWith("--") && !known.has(a)) fail(`unknown flag ${a}`);
}

const timeout = flagValue(args, "--timeout") ?? "300";
if (!/^[1-9][0-9]*$/.test(timeout)) fail("--timeout is a number of seconds");
const options = {
  noPull: args.includes("--no-pull"),
  ui: args.includes("--ui"),
  timeout,
};
// One deploy at a time on the shared host: the run (--ui, --widget and
// --widget-rollback alike) holds the host-wide lock from here to its end.
const underLock = lockedCommand({
  argv: Bun.argv,
  env: process.env,
  execPath: process.execPath,
  flock: Bun.which("flock"),
});
if (underLock) {
  console.log(`  lock      waiting for ${LOCK} (up to 900 s)`);
  const locked = Bun.spawn(underLock, {
    env: { ...process.env, SOFTISTX_DEPLOY_LOCKED: "1" },
    stdio: ["inherit", "inherit", "inherit"],
  });
  const code = await locked.exited;
  if (code === LOCK_BUSY) fail(`${LOCK} stayed taken: nothing was deployed`);
  process.exit(code);
}

/** The options once the env file is read: it can turn the backup on. */
const withEnv = (values: Record<string, string>) => ({
  ...options,
  backup: args.includes("--backup") || backupEnabled(values),
  backupMode: backupMode(values),
});
const releaseFs = {
  list: async (dir: string) => readdir(dir).catch(() => [] as string[]),
  remove: (path: string) => rm(path, { recursive: true, force: true }),
};
const step = (name: string, detail = "") =>
  console.log(`  ${name.padEnd(9)} ${detail}`);

if (args.includes("--widget-rollback")) {
  for (const f of ["--widget", "--ui", "--backup", "--timeout", "--no-pull"])
    if (args.includes(f))
      fail(
        `--widget-rollback takes only --env, --prefix and --dry-run, not ${f}`,
      );
  const at = args.indexOf("--widget-rollback");
  const next = args[at + 1];
  await rollbackWidget(
    next !== undefined && !next.startsWith("--") ? next : undefined,
  );
  process.exit(0);
}

if (args.includes("--widget")) {
  for (const f of ["--ui", "--backup", "--timeout"])
    if (args.includes(f))
      fail(
        `--widget takes only --env, --prefix, --no-pull and --dry-run, not ${f}`,
      );
  await deployWidget();
  process.exit(0);
}

if (args.includes("--dry-run")) {
  // Local reads only: the env file, if there is one. Nothing is spawned.
  const envFile = flagValue(args, "--env") ?? `${DEPLOY_DIR}/.env`;
  const values = existsSync(envFile)
    ? parseEnv(await Bun.file(envFile).text())
    : {};
  let prefix: string;
  try {
    prefix = resolvePrefix(flagValue(args, "--prefix"), values["STACK_PREFIX"]);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const namePrefix = prefix ? `${prefix}-` : "";
  const compose = `docker compose -f ${DEPLOY_DIR}/docker-compose.yaml --env-file ${envFile}`;
  console.log(
    `dry run: nothing is pulled, built, started or written (env file ${envFile}, stack ${prefix || "default"})`,
  );
  const planned = withEnv(values);
  console.log(
    renderPlan(
      deploySteps({
        options: planned,
        apiRoot: API_ROOT,
        uiRoot: uiContext(values),
        compose,
        namePrefix,
      }),
    ),
  );
  console.log(
    `\n${planned.backup ? backupLine(planned.backupMode) : BACKUP_OFF_LINE}`,
  );
  const problems = existsSync(envFile)
    ? envProblems(values, { backup: planned.backup })
    : [`${envFile} is missing: cp deploy/.env.example ${envFile}, fill it`];
  const captcha = options.ui ? captchaSecretProblem(values) : undefined;
  if (captcha) problems.push(captcha);
  if (problems.length > 0) {
    console.log(`\nthe real run would stop on:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log("\nthe env file is complete; the real run would go ahead");
  process.exit(0);
}

// The images' `bun install` reads @softistx from npmjs with this token (a BuildKit
// secret of the compose file): set before loadStack copies the environment.
ensureReadToken();
const stack = await loadStack(args);

const { backup, backupMode: mode } = withEnv(stack.values);
const problems = envProblems(stack.values, { backup });
if (problems.length > 0)
  fail(`the settings in ${stack.envFile}:\n  ${problems.join("\n  ")}`);

// The UI's demo and contact forms need the captcha secret: refused before
// anything is pulled or built. Without --ui the file is not asked for.
const captchaProblem = options.ui
  ? captchaSecretProblem(stack.values)
  : undefined;
if (captchaProblem) fail(captchaProblem);

const proxy = await $`docker network inspect proxy`.quiet().nothrow();
if (proxy.exitCode !== 0)
  fail(
    "the external docker network `proxy` does not exist (nxgt-docker creates it)",
  );

if (!options.noPull) {
  const dirs = options.ui ? [API_ROOT, uiContext(stack.values)] : [API_ROOT];
  for (const dir of dirs) {
    const out = (await $`git pull --ff-only`.cwd(dir).text())
      .trim()
      .split("\n")
      .pop();
    step("pull", `${dir}: ${out}`);
  }
} else {
  step("skip", "git pull (--no-pull)");
}

const profile = [
  ...(options.ui ? ["--profile", "ui"] : []),
  ...(backup ? ["--profile", "backup"] : []),
];
step("backup", backup ? backupLine(mode) : BACKUP_OFF_LINE);
step(
  "build",
  `api, ${backup ? "backup, " : ""}minio-init (cached layers make a rerun cheap)`,
);
await stack.compose(...profile, "build");

// The key file is read by the image's user, not by the host user: a root
// one-shot of the built image hands it over (mode 0600).
if (bumailKeyExists(stack.values)) {
  step("chown", "the bumail key file to the api image's user, mode 0600");
  await $`docker ${bumailKeyChownArgs(stack.values, stack.namePrefix)}`;
}
if (anthropicKeyExists(stack.values)) {
  step("chown", "the Anthropic key file to the api image's user, mode 0600");
  await $`docker ${anthropicKeyChownArgs(stack.values, stack.namePrefix)}`;
}
if (pushKeysExist(stack.values)) {
  step("chown", "the VAPID key file to the api image's user, mode 0600");
  await $`docker ${pushKeysChownArgs(stack.values, stack.namePrefix)}`;
}
if (options.ui) {
  step("chown", "the captcha secret file to the image's user, mode 0600");
  await $`docker ${captchaSecretChownArgs(stack.values, stack.namePrefix)}`;
}

try {
  await rollout({ stack, profile, ui: options.ui, timeout, step });
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

await stack.compose(
  ...profile,
  "ps",
  "--format",
  "table {{.Name}}\t{{.Status}}",
);
step("healthy", `${stack.namePrefix}pulsarix is up`);

// Free the disk once the new containers are healthy (never before: a failed deploy
// keeps the old images to roll back to). Only this app's images; never
// `system prune -a` nor `--volumes`. The widget path (--widget) builds no image and
// never gets here.
const lines = async (cmd: Promise<{ stdout: Buffer }>) =>
  (await cmd).stdout
    .toString()
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
await $`docker image prune -f`.quiet().nothrow();
const stale = staleImages({
  images: await lines(
    $`docker image ls --format ${"{{.Repository}}:{{.Tag}}"}`.quiet().nothrow(),
  ),
  inUse: await lines(
    $`docker ps -a --format ${"{{.Image}}"}`.quiet().nothrow(),
  ),
  keepTag: process.env["TAG"] ?? stack.values["TAG"] ?? "local",
  namePrefix: stack.namePrefix,
});
for (const ref of stale) await $`docker rmi ${ref}`.quiet().nothrow();
await $`docker builder prune -f --filter until=24h`.quiet().nothrow();
step(
  "prune",
  `${stale.length} old pulsarix image tag(s) removed, build cache > 24 h`,
);

/** Every file under `dir`, relative, with `/` separators; none when it is absent. */
async function listFiles(dir: string, base = ""): Promise<string[]> {
  const entries = await readdir(join(dir, base), { withFileTypes: true }).catch(
    () => [],
  );
  const files: string[] = [];
  for (const e of entries) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) files.push(...(await listFiles(dir, rel)));
    else files.push(rel);
  }
  return files;
}

/**
 * `--widget`: see the header and widget.ts. The build runs in a scratch copy
 * of the checkout (tracked files, node_modules linked), so `dist` is never
 * deleted; its files are copied in, the loader and manifest last, each through
 * a temporary name and a rename so no request reads half a file.
 */
async function deployWidget(): Promise<void> {
  const envFile = flagValue(args, "--env") ?? `${DEPLOY_DIR}/.env`;
  const values = existsSync(envFile)
    ? parseEnv(await Bun.file(envFile).text())
    : {};
  let prefix: string;
  try {
    prefix = resolvePrefix(flagValue(args, "--prefix"), values["STACK_PREFIX"]);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const container = `${prefix ? `${prefix}-` : ""}pulsarix-ui`;
  const { dist, root } = widgetPaths(values, DEPLOY_DIR);
  const sprites = iconSpritesDir(process.env, uiContext(values), API_ROOT);
  const probe = ["docker", "exec", container, "wget", "-qO-"];
  const url = "http://127.0.0.1:3000/widget/v1/loader.js";
  const sheetUrl = `http://127.0.0.1:3000/widget/v1/${ICON_SHEET}`;
  const pull = options.noPull
    ? "skip git pull (--no-pull)"
    : `git -C ${root} pull --ff-only`;

  if (args.includes("--dry-run")) {
    console.log(
      `dry run: nothing is pulled, built or written (widget ${root}, served dist ${dist})`,
    );
    console.log(
      renderPlan([
        { name: "pull", detail: root, command: pull },
        {
          name: "install",
          detail: root,
          command: `bun install --frozen-lockfile`,
        },
        {
          name: "build",
          detail: "in a scratch copy of the checkout, so dist is never deleted",
          command: `REQUIRE_ICONS=1 ICON_SPRITES_DIR=${sprites} bun scripts/build.ts`,
        },
        {
          name: "snapshot",
          detail: `the build into ${releasesDir(root)}/<id>; the last 5 releases are kept`,
        },
        {
          name: "copy",
          detail: `into ${dist} in place, loader.js and manifest.json last; the mount keeps working, no restart`,
        },
        {
          name: "clean",
          detail:
            "stale files after the new loader is in place, keeping the bundle the previous manifest named",
        },
        {
          name: "check",
          detail: "/widget/v1/loader.js answers 200",
          command: `${probe.join(" ")} ${url}`,
        },
        {
          name: "check",
          detail: `/widget/v1/${ICON_SHEET} answers 200 when the build wrote it`,
          command: `${probe.join(" ")} ${sheetUrl}`,
        },
        {
          name: "smoke",
          detail: `public loader.js and its bundle: 200, JavaScript, PulsarixWidget marker; on failure roll back by itself and exit 1`,
          command: `fetch https://${values["UI_HOSTNAME"] ?? "<UI_HOSTNAME>"}/widget/v1/loader.js?smoke=<nonce>`,
        },
      ]),
    );
    return;
  }

  if (!existsSync(root)) fail(`no widget checkout at ${root}`);
  if (!existsSync(sprites))
    fail(
      `no icon sprite sheets at ${sprites}: check out pulsarix-ui beside this repository or set ICON_SPRITES_DIR`,
    );
  ensureReadToken();
  if (options.noPull) step("skip", "git pull (--no-pull)");
  else {
    const out = (await $`git pull --ff-only`.cwd(root).text())
      .trim()
      .split("\n")
      .pop();
    step("pull", `${root}: ${out}`);
  }
  await $`bun install --frozen-lockfile`.cwd(root);

  const scratch = await mkdtemp(join(tmpdir(), "widget-build-"));
  try {
    const tracked = (await $`git ls-files -z`.cwd(root).text())
      .split("\0")
      .filter((f) => f !== "" && existsSync(join(root, f)));
    for (const f of tracked) {
      await mkdir(dirname(join(scratch, f)), { recursive: true });
      await cp(join(root, f), join(scratch, f));
    }
    await symlink(join(root, "node_modules"), join(scratch, "node_modules"));
    step("build", `${scratch} (scratch copy of ${root})`);
    await $`bun scripts/build.ts`
      .cwd(scratch)
      .env({ ...process.env, REQUIRE_ICONS: "1", ICON_SPRITES_DIR: sprites });

    const built = await listFiles(join(scratch, "dist"));
    if (!built.includes("loader.js") || !built.includes("manifest.json"))
      fail(
        "the build produced no loader.js or manifest.json: dist left as it was",
      );
    const existing = await listFiles(dist);
    const keep = manifestWidget(
      await readFile(join(dist, "manifest.json"), "utf8").catch(
        () => undefined,
      ),
    );
    const id = releaseId(
      new Date(),
      manifestWidget(
        await readFile(join(scratch, "dist", "manifest.json"), "utf8").catch(
          () => undefined,
        ),
      ),
    );
    const releases = releasesDir(root);
    await mkdir(releases, { recursive: true });
    await cp(join(scratch, "dist"), join(releases, id), { recursive: true });
    step("snapshot", `${join(releases, id)}`);
    await syncInto(join(scratch, "dist"), dist, built, existing, keep);

    const res = await $`${probe} ${url}`.quiet().nothrow();
    if (res.exitCode !== 0 || res.stdout.length === 0)
      fail(
        `/widget/v1/loader.js did not answer 200 through ${container}: is the UI up (--ui)? Is the mount stale (docker restart ${container})?`,
      );
    const built_loader = Buffer.from(
      await Bun.file(join(scratch, "dist", "loader.js")).arrayBuffer(),
    );
    if (!res.stdout.equals(built_loader))
      fail(
        `/widget/v1/loader.js through ${container} is not the loader just built: the mount is stale (docker restart ${container})`,
      );
    let sheet = "no icon sheet in this build";
    if (expectsIconSheet(built)) {
      const icons = await $`${probe} ${sheetUrl}`.quiet().nothrow();
      if (icons.exitCode !== 0 || icons.stdout.length === 0)
        fail(
          `/widget/v1/${ICON_SHEET} did not answer 200 through ${container}: the mount is stale (docker restart ${container})`,
        );
      sheet = `/widget/v1/${ICON_SHEET} answers (${icons.stdout.length} bytes)`;
    }
    step(
      "healthy",
      `/widget/v1/loader.js answers through ${container} and is the new build (${res.stdout.length} bytes); ${sheet}`,
    );
    const verdict = await publicSmoke(values);
    if (!verdict.ok) {
      console.error(`error: smoke test failed: ${verdict.reason}`);
      const back = await restoreRelease(root, dist, undefined, id);
      await rm(join(releases, id), { recursive: true, force: true });
      if (back) {
        const again = await publicSmoke(values);
        console.error(
          `rolled back to ${back}; smoke test after the rollback: ${again.ok ? "ok" : `FAILED (${again.reason})`}`,
        );
      } else
        console.error(
          "no earlier release to roll back to: the failed build is still served",
        );
      process.exit(1);
    }
    step("smoke", `public loader.js and ${verdict.bundle} are healthy`);
    const pruned = await pruneReleases(releaseFs, releases, [id]);
    step(
      "release",
      `live ${id} (${verdict.bundle}); ${pruned.length} old release(s) pruned`,
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/**
 * Copies a build's files into `dist` in place (each through a temporary name
 * and a rename, loader.js and manifest.json last), then removes the stale ones.
 */
async function syncInto(
  from: string,
  dist: string,
  built: string[],
  existing: string[],
  keep: string | undefined,
): Promise<void> {
  const { copy, stale } = planWidgetSync({ built, existing, keep });
  for (const f of copy) {
    const target = join(dist, f);
    await mkdir(dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    await Bun.write(tmp, Bun.file(join(from, f)));
    await rename(tmp, target);
  }
  step("copy", `${copy.length} files into ${dist}`);
  for (const f of stale) await rm(join(dist, f), { force: true });
  step("clean", `${stale.length} stale file(s)${keep ? `, kept ${keep}` : ""}`);
}

/** The public smoke test: real fetch, unique query against Cloudflare's cache. */
async function publicSmoke(values: Record<string, string>) {
  const host = values["UI_HOSTNAME"];
  if (!host)
    return {
      ok: false as const,
      reason: "UI_HOSTNAME is not set in the env file",
    };
  return smokeTest({
    base: `https://${host}`,
    nonce: `${Date.now()}`,
    fetch: async (url) => {
      const res = await fetch(url, {
        headers: { "cache-control": "no-cache" },
        signal: AbortSignal.timeout(15_000),
      });
      return {
        status: res.status,
        contentType: res.headers.get("content-type") ?? "",
        body: await res.text(),
      };
    },
  });
}

/**
 * Restores a kept release into `dist` in place. `named` is a release id or a
 * bundle hash; unnamed, the one before the live bundle. `exclude` is a release
 * that must not be chosen (the one that just failed). Returns the id restored,
 * or undefined when there is nothing to restore (and says why).
 */
async function restoreRelease(
  root: string,
  dist: string,
  named: string | undefined,
  exclude?: string,
  dryRun = false,
): Promise<string | undefined> {
  const dir = releasesDir(root);
  const ids = (await releaseFs.list(dir)).filter(
    (n) => isReleaseId(n) && n !== exclude,
  );
  const releases = await Promise.all(
    ids.map(async (id) => ({
      id,
      widget: manifestWidget(
        await readFile(join(dir, id, "manifest.json"), "utf8").catch(
          () => undefined,
        ),
      ),
    })),
  );
  const live = manifestWidget(
    await readFile(join(dist, "manifest.json"), "utf8").catch(() => undefined),
  );
  const target = pickRollbackTarget({ releases, live, named });
  if (!target.ok) {
    console.error(`error: ${target.reason}`);
    return undefined;
  }
  const from = join(dir, target.id);
  const built = await listFiles(from);
  if (!built.includes("loader.js") || !built.includes("manifest.json")) {
    console.error(
      `error: release ${target.id} has no loader.js or manifest.json`,
    );
    return undefined;
  }
  if (dryRun) {
    step(
      "rollback",
      `would restore ${target.id} (${built.length} files) into ${dist}; live is ${live ?? "unknown"}`,
    );
    return target.id;
  }
  await syncInto(from, dist, built, await listFiles(dist), live);
  return target.id;
}

/** `--widget-rollback [<release>]`: see the header. */
async function rollbackWidget(named: string | undefined): Promise<void> {
  const envFile = flagValue(args, "--env") ?? `${DEPLOY_DIR}/.env`;
  const values = existsSync(envFile)
    ? parseEnv(await Bun.file(envFile).text())
    : {};
  const { dist, root } = widgetPaths(values, DEPLOY_DIR);
  if (!existsSync(root)) fail(`no widget checkout at ${root}`);
  const dry = args.includes("--dry-run");
  if (dry)
    console.log(
      `dry run: nothing is written (releases ${releasesDir(root)}, served dist ${dist})`,
    );
  const restored = await restoreRelease(root, dist, named, undefined, dry);
  if (!restored) process.exit(1);
  if (dry) return;
  const verdict = await publicSmoke(values);
  if (!verdict.ok) {
    console.error(
      `error: rolled back to ${restored} but the smoke test failed: ${verdict.reason}`,
    );
    process.exit(1);
  }
  step("smoke", `public loader.js and ${verdict.bundle} are healthy`);
  step("rollback", `live ${restored} (${verdict.bundle})`);
}
