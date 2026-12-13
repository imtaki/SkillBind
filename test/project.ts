import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { onTestFinished } from "vitest";

export async function write(
  root: string,
  path: string,
  contents: string | Buffer,
) {
  const filename = join(root, path);
  await mkdir(dirname(filename), { recursive: true });
  await writeFile(filename, contents);
}

export async function temporaryProject() {
  const root = await mkdtemp(join(tmpdir(), "skillbind test "));
  onTestFinished(() => rm(root, { force: true, recursive: true }));
  return root;
}

export async function snapshot(
  root: string,
  path = root,
): Promise<Record<string, string>> {
  const entries = await readdir(path, { withFileTypes: true });
  const result: Record<string, string> = {};
  for (const entry of entries) {
    const fullPath = join(path, entry.name);
    const key = relative(root, fullPath).split(sep).join("/");
    if (entry.isDirectory()) {
      result[key] = "directory";
      Object.assign(result, await snapshot(root, fullPath));
    } else if (entry.isSymbolicLink()) {
      result[key] = `link:${await readlink(fullPath)}`;
    } else if (entry.isFile()) {
      result[key] = createHash("sha256")
        .update(await readFile(fullPath))
        .digest("hex");
    } else {
      result[key] = "special";
    }
  }
  return result;
}
