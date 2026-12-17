import { type BigIntStats, constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import {
  hashFiles,
  maxPayloadBytes,
  maxPayloadFiles,
  pathKey,
  pathParts,
  registerPath,
} from "./payload.ts";

const readFlags =
  process.platform === "win32"
    ? constants.O_RDONLY
    : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const maxSiblings = 16_384;

function isMissing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export function sameEntry(a: BigIntStats, b: BigIntStats) {
  return a.dev === b.dev && a.ino === b.ino;
}

function sameSnapshot(a: BigIntStats, b: BigIntStats) {
  return (
    sameEntry(a, b) &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  );
}

async function checkSpelling(parent: string, name: string) {
  let count = 0;
  const expected = pathKey(name);
  for await (const entry of await opendir(parent)) {
    if (++count > maxSiblings)
      throw new Error("Too many sibling paths to verify");
    if (pathKey(entry.name) === expected && entry.name !== name)
      throw new Error("Ambiguous casing or Unicode spelling at a project path");
  }
}

export async function inspectProject(cwd: string) {
  const root = await realpath(cwd);
  const identity = await lstat(root, { bigint: true });
  if (!identity.isDirectory())
    throw new Error("Project root must be a directory");

  async function checkRoot() {
    const stat = await lstat(root, { bigint: true });
    if (
      !stat.isDirectory() ||
      !sameEntry(stat, identity) ||
      relative(root, await realpath(root))
    )
      throw new Error("Project root changed");
  }

  async function inspect(
    path: string,
    leaf: "file" | "directory",
    exact = true,
  ) {
    const parts = pathParts(path);
    await checkRoot();
    let filename = root;
    for (const [index, part] of parts.entries()) {
      if (exact) await checkSpelling(filename, part);
      filename = join(filename, part);
      const stat = await lstat(filename, { bigint: true }).catch(
        (error: unknown) => {
          if (isMissing(error)) return undefined;
          throw error;
        },
      );
      if (!stat) return undefined;
      const final = index === parts.length - 1;
      const directory = !final || leaf === "directory";
      if (
        stat.dev !== identity.dev ||
        (directory
          ? !stat.isDirectory()
          : !stat.isFile() || stat.nlink !== 1n) ||
        relative(filename, await realpath(filename))
      ) {
        throw new Error("Unsafe project path or unexpected entry type");
      }
      if (final) return { filename, stat };
    }
  }

  async function readFile(path: string, limit: number, exact = true) {
    const entry = await inspect(path, "file", exact);
    if (!entry) return undefined;
    const handle = await open(entry.filename, readFlags);
    try {
      const before = await handle.stat({ bigint: true });
      if (
        !before.isFile() ||
        !sameSnapshot(before, entry.stat) ||
        !sameEntry(
          (await inspect(path, "file", exact))?.stat ?? identity,
          before,
        )
      )
        throw new Error("Project file changed before reading");
      if (before.size > limit)
        throw new Error("Project file exceeds its byte limit");
      const bytes = Buffer.alloc(Number(before.size));
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(
          bytes,
          offset,
          bytes.length - offset,
          offset,
        );
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      const after = await handle.stat({ bigint: true });
      const current = await inspect(path, "file", exact);
      if (
        offset !== bytes.length ||
        !current ||
        !sameSnapshot(before, after) ||
        !sameSnapshot(current.stat, after)
      )
        throw new Error("Project file changed during reading");
      return { bytes, stat: after };
    } finally {
      await handle.close();
    }
  }

  async function readTree(path: string) {
    const start = await inspect(path, "directory");
    if (!start) return undefined;
    const files = new Map<string, Buffer>();
    const modes = new Map<string, number>();
    const entries = new Map<string, { path: string; directory: boolean }>();
    const snapshots = new Map<string, BigIntStats>([["", start.stat]]);
    const directories = new Set<string>();
    let total = 0;

    async function readDirectory(parent: string, filename: string) {
      for await (const entry of await opendir(filename)) {
        const name = parent ? `${parent}/${entry.name}` : entry.name;
        const child = `${path}/${name}`;
        registerPath(entries, name, entry.isDirectory());
        if (entry.isDirectory()) {
          const current = await inspect(child, "directory", false);
          if (!current)
            throw new Error("Project directory changed during reading");
          snapshots.set(name, current.stat);
          directories.add(name);
          await readDirectory(name, current.filename);
        } else {
          if (!entry.isFile() || files.size >= maxPayloadFiles)
            throw new Error(
              "Project payload contains unsafe entries or too many files",
            );
          const result = await readFile(child, maxPayloadBytes - total, false);
          if (!result) throw new Error("Project file changed during reading");
          total += result.bytes.length;
          snapshots.set(name, result.stat);
          files.set(name, result.bytes);
          modes.set(name.normalize("NFC"), Number(result.stat.mode & 0o777n));
        }
      }
    }
    await readDirectory("", start.filename);
    for (const [name, earlier] of snapshots) {
      const current = name
        ? await inspect(
            `${path}/${name}`,
            directories.has(name) ? "directory" : "file",
            false,
          )
        : await inspect(path, "directory");
      if (!current || !sameSnapshot(current.stat, earlier))
        throw new Error("Project payload changed during reading");
    }
    return {
      files,
      directories,
      modes,
      integrity: hashFiles(files),
      stat: start.stat,
    };
  }

  async function listDirectories(path: string) {
    const start = await inspect(path, "directory");
    if (!start) return [];
    const names: string[] = [];
    let count = 0;
    for await (const entry of await opendir(start.filename)) {
      if (++count > maxSiblings)
        throw new Error("Too many sibling paths to list");
      if (entry.isDirectory() || entry.isSymbolicLink()) names.push(entry.name);
    }
    const end = await inspect(path, "directory");
    if (!end || !sameSnapshot(start.stat, end.stat))
      throw new Error("Directory changed while listing it");
    return names.sort();
  }

  return {
    root,
    inspect,
    readFile,
    readTree,
    listDirectories,
  };
}

export type ProjectFiles = Awaited<ReturnType<typeof inspectProject>>;
