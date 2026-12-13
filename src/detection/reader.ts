import type { BigIntStats } from "node:fs";
import { constants, lstat, open, opendir, realpath } from "node:fs/promises";
import { join, relative } from "node:path";

export const maxInputBytes = 1024 * 1024;
const maxDirectoryEntries = 128;
const flags =
  process.platform === "win32"
    ? constants.O_RDONLY
    : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

export type DetectionWarning = {
  path: string;
  message: string;
};

function portableComponent(name: string) {
  return (
    /^[a-z0-9._-]+$/i.test(name) &&
    !name.endsWith(".") &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)
  );
}

function sameEntry(left: BigIntStats, right: BigIntStats) {
  return left.ino === right.ino && left.dev === right.dev;
}

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function projectReader(cwd: string, warnings: DetectionWarning[]) {
  const root = await realpath(cwd);
  const rootStat = await lstat(root, { bigint: true });
  if (!rootStat.isDirectory())
    throw new Error("Project root must be a directory");

  function warn(path: string, message: string) {
    warnings.push({ path, message });
    return undefined;
  }

  async function inspect(path: string, type: "file" | "directory") {
    const components = path.split("/");
    if (!components.every(portableComponent))
      return warn(".", "Ignored an unsafe evidence path");
    try {
      let filename = root;
      let stat = await lstat(root, { bigint: true });
      if (!stat.isDirectory() || !sameEntry(rootStat, stat)) {
        return warn(path, "Project root changed during detection");
      }
      for (const [index, component] of components.entries()) {
        filename = join(filename, component);
        stat = await lstat(filename, { bigint: true });
        const directory = index < components.length - 1 || type === "directory";
        if (directory ? !stat.isDirectory() : !stat.isFile()) {
          return warn(path, "Expected a regular project file or directory");
        }
      }
      if (relative(filename, await realpath(filename)) !== "") {
        return warn(
          path,
          "Evidence path resolves outside its expected location",
        );
      }
      if (type === "file" && stat.size > maxInputBytes)
        return warn(path, "Evidence exceeds 1 MiB");
      return { filename, stat };
    } catch (error) {
      return missing(error)
        ? undefined
        : warn(path, "Unable to inspect evidence");
    }
  }

  return {
    async hasFile(path: string) {
      return (await inspect(path, "file")) !== undefined;
    },

    async readText(path: string) {
      const observed = await inspect(path, "file");
      if (!observed) return undefined;
      try {
        const handle = await open(observed.filename, flags);
        try {
          const before = await handle.stat({ bigint: true });
          const confirmed = await inspect(path, "file");
          if (
            !before.isFile() ||
            !confirmed ||
            !sameEntry(observed.stat, before) ||
            !sameEntry(confirmed.stat, before)
          ) {
            return warn(path, "Evidence changed before it could be read");
          }
          const buffer = Buffer.alloc(maxInputBytes + 1);
          let length = 0;
          while (length < buffer.length) {
            const { bytesRead } = await handle.read(
              buffer,
              length,
              buffer.length - length,
              length,
            );
            if (bytesRead === 0) break;
            length += bytesRead;
          }
          if (length > maxInputBytes)
            return warn(path, "Evidence exceeds 1 MiB");
          const after = await handle.stat({ bigint: true });
          const current = await inspect(path, "file");
          if (
            !current ||
            !sameEntry(current.stat, after) ||
            before.mtimeNs !== after.mtimeNs ||
            before.ctimeNs !== after.ctimeNs ||
            BigInt(length) !== after.size
          ) {
            return warn(path, "Evidence changed during detection");
          }
          try {
            return new TextDecoder("utf-8", { fatal: true }).decode(
              buffer.subarray(0, length),
            );
          } catch {
            return warn(path, "Evidence is not valid UTF-8");
          }
        } finally {
          await handle.close();
        }
      } catch {
        return warn(path, "Unable to read evidence");
      }
    },

    async listFiles(path: string, extension: RegExp) {
      const observed = await inspect(path, "directory");
      if (!observed) return [];
      try {
        const names: string[] = [];
        let count = 0;
        for await (const entry of await opendir(observed.filename)) {
          if (++count > maxDirectoryEntries) {
            warn(path, "Evidence directory exceeds 128 entries");
            return [];
          }
          if (!extension.test(entry.name)) continue;
          if (!portableComponent(entry.name) || entry.isSymbolicLink()) {
            warn(path, "Ignored an unsafe evidence entry");
          } else if (entry.isFile()) {
            names.push(`${path}/${entry.name}`);
          }
        }
        const confirmed = await inspect(path, "directory");
        if (
          !confirmed ||
          !sameEntry(confirmed.stat, observed.stat) ||
          confirmed.stat.mtimeNs !== observed.stat.mtimeNs ||
          confirmed.stat.ctimeNs !== observed.stat.ctimeNs
        ) {
          warn(path, "Evidence directory changed during detection");
          return [];
        }
        return names.sort();
      } catch {
        warn(path, "Unable to list evidence directory");
        return [];
      }
    },
  };
}
