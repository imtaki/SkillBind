import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";
import {
  mkdir,
  mkdtemp,
  open,
  rename,
  rm,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { maxStateBytes } from "../config/state.ts";
import { inspectProject, type ProjectFiles, sameEntry } from "./filesystem.ts";
import type { Payload } from "./payload.ts";
import { type PlanOptions, preparePlan } from "./plan.ts";

type Expected =
  | {
      hash: string;
      stat?: BigIntStats | undefined;
      modes?: ReadonlyMap<string, number> | undefined;
    }
  | undefined;
type Body = Buffer | Payload;
type Change = {
  path: string;
  type: "file" | "directory";
  before: Expected;
  after: Expected;
  write: boolean;
  body?: Body | undefined;
  backup?: string | undefined;
};
type Scratch = {
  change: Change;
  folder: string;
  stat?: BigIntStats | undefined;
  parked?: Expected;
  installed?: Expected;
};
type Created = { path: string; stat: BigIntStats };

const guardPath = ".skillbind-write.lock";
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const relativePath = (root: string, filename: string) =>
  relative(root, filename).split(sep).join("/");

async function observe(
  project: ProjectFiles,
  path: string,
  type: Change["type"],
): Promise<Expected> {
  if (type === "file") {
    const file = await project.readFile(path, maxStateBytes);
    return file && { hash: hash(file.bytes), stat: file.stat };
  }
  const tree = await project.readTree(path);
  return tree && { hash: tree.integrity, stat: tree.stat, modes: tree.modes };
}

async function verify(
  project: ProjectFiles,
  path: string,
  type: Change["type"],
  expected: Expected,
) {
  const found = await observe(project, path, type);
  if (
    found?.hash !== expected?.hash ||
    (process.platform !== "win32" &&
      expected?.modes &&
      [...expected.modes].some(
        ([name, mode]) => found?.modes?.get(name) !== mode,
      )) ||
    (expected?.stat && (!found?.stat || !sameEntry(expected.stat, found.stat)))
  )
    throw new Error(`Observed bytes or entry changed at ${path}`);
  return found;
}

async function ensureParents(
  project: ProjectFiles,
  path: string,
  created: Created[],
  mode?: number,
) {
  let parent = "";
  for (const component of path.split("/").slice(0, -1)) {
    parent = parent ? `${parent}/${component}` : component;
    if (await project.inspect(parent, "directory")) continue;
    await mkdir(join(project.root, parent), { mode });
    const entry = await project.inspect(parent, "directory");
    if (!entry)
      throw new Error(`Unable to verify newly created directory ${parent}`);
    created.push({ path: parent, stat: entry.stat });
  }
}

async function writeTree(
  filename: string,
  { files, modes }: Payload,
  directories: Iterable<string> = [],
) {
  await mkdir(filename, { mode: 0o700 });
  for (const directory of directories) {
    await mkdir(join(filename, directory), { recursive: true, mode: 0o700 });
  }
  for (const [file, bytes] of files) {
    const path = join(filename, file);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const fileHandle = await open(path, "wx", 0o600);
    try {
      await fileHandle.writeFile(bytes);
      if (process.platform !== "win32") {
        const mode = modes.get(file.normalize("NFC"));
        if (
          mode === undefined ||
          !Number.isInteger(mode) ||
          mode < 0 ||
          mode > 0o777
        )
          throw new Error("Missing or invalid file permissions");
        await fileHandle.chmod(mode);
      }
    } finally {
      await fileHandle.close();
    }
  }
}

async function checkFolder(
  project: ProjectFiles,
  folder: string,
  stat: BigIntStats | undefined,
) {
  const current = await project.inspect(folder, "directory");
  if (!stat || !current || !sameEntry(stat, current.stat))
    throw new Error(`Transaction directory changed at ${folder}`);
}

async function restore(project: ProjectFiles, scratch: Scratch) {
  const { folder, change, parked, installed } = scratch;
  await checkFolder(project, folder, scratch.stat);
  if (parked) await verify(project, `${folder}/before`, change.type, parked);
  if (installed) {
    await verify(project, `${folder}/rollback`, change.type, undefined);
    await verify(project, change.path, change.type, installed);
    await rename(
      join(project.root, change.path),
      join(project.root, folder, "rollback"),
    );
  }
  if (parked) {
    await verify(project, change.path, change.type, undefined);
    await rename(
      join(project.root, folder, "before"),
      join(project.root, change.path),
    );
  }
}

async function copyBackups(
  prepared: Awaited<ReturnType<typeof preparePlan>>,
  changes: readonly Change[],
  active: () => Promise<void>,
) {
  const required = changes.filter(({ backup }) => backup !== undefined);
  if (!required.length) return;
  const { project, recoveryHome, recoveryRun } = prepared;
  const recovery = await inspectProject(recoveryHome);
  if (relative(recovery.root, recoveryHome))
    throw new Error("Recovery home changed since review");
  const base = ".skillbind-recovery";
  const run = relativePath(recovery.root, recoveryRun);
  const created: Created[] = [];
  await ensureParents(recovery, run, created, 0o700);
  const directory = await recovery.inspect(base, "directory");
  if (
    !directory ||
    (process.getuid &&
      (directory.stat.uid !== BigInt(process.getuid()) ||
        (directory.stat.mode & 0o077n) !== 0n))
  )
    throw new Error(
      "Recovery directory must be private and owned by the current user",
    );
  await mkdir(recoveryRun, { mode: 0o700 });

  for (const change of required) {
    await active();
    const current = await project.readTree(change.path);
    if (
      !current ||
      current.integrity !== change.before?.hash ||
      (change.before.stat && !sameEntry(change.before.stat, current.stat))
    )
      throw new Error(`Target changed before backup at ${change.path}`);
    const path = `${run}/${change.path}`;
    await ensureParents(recovery, path, created, 0o700);
    await writeTree(join(recovery.root, path), current, current.directories);
    await verify(recovery, path, "directory", {
      hash: current.integrity,
      modes: current.modes,
    });
  }
}

async function execute(
  prepared: Awaited<ReturnType<typeof preparePlan>>,
  changes: readonly Change[],
  signal?: AbortSignal,
) {
  const { project } = prepared;
  const verifyBefore = async () => {
    for (const change of changes)
      await verify(project, change.path, change.type, change.before);
  };
  signal?.throwIfAborted();
  if (!changes.some(({ write }) => write)) {
    await verifyBefore();
    return;
  }

  if (await project.inspect(guardPath, "file"))
    throw new Error(
      `Project is locked by ${guardPath}. Check for another writer before removing a stale guard.`,
    );
  const guard = await open(join(project.root, guardPath), "wx", 0o600);
  const scratch: Scratch[] = [];
  const created: Created[] = [];
  const retained = new Set<string>();
  const recovery = changes.some(({ backup }) => backup !== undefined)
    ? prepared.recoveryRun
    : undefined;
  let guardStat: BigIntStats | undefined;
  let failure: unknown;
  let committed = false;

  async function checkGuard() {
    const entry = await project.inspect(guardPath, "file");
    if (!guardStat || !entry || !sameEntry(guardStat, entry.stat))
      throw new Error("Project write guard changed");
  }
  async function active() {
    signal?.throwIfAborted();
    await checkGuard();
  }
  try {
    guardStat = await guard.stat({ bigint: true });
    await active();
    await verifyBefore();
    await copyBackups(prepared, changes, active);
    const installed = new Map<string, Expected>();

    for (const change of changes) {
      if (!change.write) continue;
      await active();
      await ensureParents(project, change.path, created);
      const target = join(project.root, change.path);
      const workspace = await mkdtemp(join(dirname(target), ".skillbind-"));
      const folder = relativePath(project.root, workspace);
      const entry: Scratch = { change, folder };
      scratch.push(entry);
      entry.stat = (await project.inspect(folder, "directory"))?.stat;
      await checkFolder(project, folder, entry.stat);

      const pending = `${folder}/after`;
      let next: Expected;
      if (change.after) {
        const content = change.body;
        if (!content)
          throw new Error(`Missing staged bytes for ${change.path}`);
        if (Buffer.isBuffer(content))
          await writeFile(join(project.root, pending), content, {
            flag: "wx",
            mode: 0o600,
          });
        else await writeTree(join(project.root, pending), content);
        next = await verify(project, pending, change.type, change.after);
      }

      await active();
      await checkFolder(project, folder, entry.stat);
      await verify(project, `${folder}/before`, change.type, undefined);
      const original = await verify(
        project,
        change.path,
        change.type,
        change.before,
      );
      if (original) {
        await rename(target, join(workspace, "before"));
        entry.parked = original;
        // A replaced original must remain the exact tree verified before the swap.
        await verify(project, `${folder}/before`, change.type, original);
      }
      if (next) {
        await active();
        await verify(project, pending, change.type, next);
        await verify(project, change.path, change.type, undefined);
        await rename(join(project.root, pending), target);
        entry.installed = next;
      }
      installed.set(change.path, next);
      await verify(project, change.path, change.type, next);
    }

    await active();
    for (const change of changes) {
      await verify(
        project,
        change.path,
        change.type,
        change.write ? installed.get(change.path) : change.after,
      );
    }
    await active();
    committed = true;
  } catch (error) {
    failure = error;
    for (const entry of scratch.toReversed()) {
      try {
        if (entry.parked || entry.installed) await restore(project, entry);
      } catch {
        retained.add(join(project.root, entry.folder));
      }
    }
  }

  for (const entry of scratch.toReversed()) {
    const path = join(project.root, entry.folder);
    if (retained.has(path)) continue;
    try {
      await checkFolder(project, entry.folder, entry.stat);
      if (committed && entry.parked)
        await verify(
          project,
          `${entry.folder}/before`,
          entry.change.type,
          entry.parked,
        );
      if (!committed && entry.installed)
        await verify(
          project,
          `${entry.folder}/rollback`,
          entry.change.type,
          entry.installed,
        );
      await rm(path, { recursive: true });
    } catch {
      retained.add(path);
    }
  }
  if (!committed) {
    for (const directory of created.toReversed()) {
      const path = join(project.root, directory.path);
      try {
        await checkFolder(project, directory.path, directory.stat);
        await rmdir(path);
      } catch (error) {
        if (
          !(
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOTEMPTY"
          )
        )
          retained.add(path);
      }
    }
  }
  try {
    await guard.close();
    await checkGuard();
    const path = join(project.root, guardPath);
    if (!committed && retained.size) retained.add(path);
    else await unlink(path);
  } catch {
    retained.add(join(project.root, guardPath));
  }

  if (retained.size) {
    const affected = scratch.map(({ change }) => change.path);
    const paths = [...retained, ...(recovery ? [recovery] : [])];
    throw new Error(
      `${committed ? "Applied changes, but cleanup failed" : "Could not finish rollback"}. Affected paths ${affected.join(", ")}. Inspect ${paths.join(", ")}`,
      { cause: failure },
    );
  }
  if (!committed && recovery)
    throw new Error(
      `Transaction stopped. Recovery copies may be present at ${recovery}`,
      { cause: failure },
    );
  if (!committed) throw failure;
}

export async function planProject(options: PlanOptions) {
  const prepared = await preparePlan(options);
  const { preview } = prepared;
  const targets: Change[] = prepared.operations.map(
    ({ path, identity, modes, observed, desired, action, backup }) => {
      const before =
        observed?.kind === "present"
          ? { hash: observed.integrity, stat: identity, modes }
          : undefined;
      const write = action !== "unchanged" && action !== "adopt";
      const body = prepared.payloads.get(path);
      const after = write
        ? desired && { hash: desired.skill.integrity, modes: body?.modes }
        : before;
      return {
        path,
        type: "directory",
        before,
        after,
        write,
        body,
        backup,
      };
    },
  );
  const state: Change[] = prepared.state.map(
    ({ path, before, identity, after }) => {
      const expected = before && { hash: hash(before), stat: identity };
      const write = !before?.equals(after);
      return {
        path,
        type: "file",
        before: expected,
        after: write ? { hash: hash(after) } : expected,
        write,
        body: after,
      };
    },
  );
  return Object.freeze({
    preview,
    async apply(approved: typeof preview) {
      if (approved !== preview)
        throw new Error("Approval must match the reviewed plan");
      if (preview.blocked)
        throw new Error("Resolve target conflicts before applying");
      await execute(prepared, [...targets, ...state], options.signal);
    },
  });
}
