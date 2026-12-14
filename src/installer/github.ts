import { parseDocument } from "yaml";
import { z } from "zod";
import { type Skill, skillSchema } from "../registry/schemas.ts";
import {
  hashFiles,
  maxPayloadBytes,
  maxPayloadFiles,
  pathKey,
  pathParts,
  registerPath,
} from "./payload.ts";

const gitSha = z.string().regex(/^[0-9a-f]{40}$/);
const commitResponse = z.object({
  sha: gitSha,
  tree: z.object({ sha: gitSha }),
});
const treeEntry = z.object({
  path: z.string(),
  type: z.string(),
  mode: z.string(),
  size: z.number().int().nonnegative().optional(),
});
const treeResponse = z.object({
  sha: gitSha,
  truncated: z.literal(false),
  tree: z.array(treeEntry).max(100_000),
});
type TreeEntry = z.infer<typeof treeEntry>;

const noticeDirectory = ".skillbind-notices";
const maxCommitBytes = 1024 * 1024;
const maxTreeBytes = 8 * 1024 * 1024;
const retrievalDeadlineMs = 30_000;

async function getBytes(
  request: typeof fetch,
  url: string,
  limit: number,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const response = await request(url, {
    redirect: "error",
    credentials: "omit",
    signal,
    headers: {
      Accept: url.startsWith("https://api.github.com/")
        ? "application/vnd.github+json"
        : "*/*",
    },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Pinned GitHub request failed (HTTP ${response.status})`);
  }
  const reader = response.body.getReader();
  const bytes = Buffer.alloc(limit);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return bytes.subarray(0, length);
      if (value.byteLength > limit - length) {
        await reader.cancel();
        throw new Error("Pinned GitHub response exceeded its byte limit");
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

function json(bytes: Buffer): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Pinned GitHub response is not valid UTF-8 JSON");
  }
}

const directory = (entry?: TreeEntry) =>
  entry?.type === "tree" && entry.mode === "040000";

function checkParents(tree: ReadonlyMap<string, TreeEntry>, path: string) {
  let parent = "";
  for (const part of pathParts(path).slice(0, -1)) {
    parent += parent ? `/${part}` : part;
    if (!directory(tree.get(parent)))
      throw new Error("Missing or unsafe directory in pinned GitHub tree");
  }
}

function manifestName(bytes: Buffer) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    bytes.subarray(0, 16 * 1024),
    { stream: true },
  );
  const header = /^---\r?\n([\s\S]*?)\r?\n---[\t ]*(?:\r?\n|$)/.exec(text)?.[1];
  if (header === undefined)
    throw new Error("Expected bounded SKILL.md front matter");
  const doc = parseDocument(header);
  if (doc.errors.length > 0) throw new Error("Invalid SKILL.md front matter");
  return doc.get("name");
}

/** Call only with a reviewed catalog or historical revision. */
export async function stageGitHub(
  skill: Skill,
  request: typeof fetch = fetch,
  cancellation?: AbortSignal,
) {
  const approved = skillSchema.safeParse(skill);
  if (!approved.success) throw new Error("Invalid reviewed source metadata");
  const { source, noticePaths, installName, integrity } = approved.data;
  const timeout = AbortSignal.timeout(retrievalDeadlineMs);
  const signal = cancellation
    ? AbortSignal.any([timeout, cancellation])
    : timeout;
  const api = `https://api.github.com/repos/${source.repository}/git`;
  const commit = commitResponse.safeParse(
    json(
      await getBytes(
        request,
        `${api}/commits/${source.commit}`,
        maxCommitBytes,
        signal,
      ),
    ),
  );
  if (!commit.success || commit.data.sha !== source.commit)
    throw new Error("GitHub did not return the exact pinned commit");
  const treeSha = commit.data.tree.sha;
  const result = treeResponse.safeParse(
    json(
      await getBytes(
        request,
        `${api}/trees/${treeSha}?recursive=1`,
        maxTreeBytes,
        signal,
      ),
    ),
  );
  if (!result.success || result.data.sha !== treeSha)
    throw new Error("GitHub did not return a complete pinned tree");
  const tree = new Map(result.data.tree.map((entry) => [entry.path, entry]));
  if (tree.size !== result.data.tree.length)
    throw new Error("Duplicate entry in pinned GitHub tree");
  checkParents(tree, source.path);
  if (!directory(tree.get(source.path)))
    throw new Error("Pinned skill directory is absent or unsafe");

  const paths = new Map<string, { path: string; directory: boolean }>();
  const downloads = new Map<string, { path: string; size: number }>();
  const modes = new Map<string, number>();
  let total = 0;
  function add(destination: string, entry: TreeEntry | undefined) {
    if (
      entry?.type !== "blob" ||
      !["100644", "100755"].includes(entry.mode) ||
      entry.size === undefined
    )
      throw new Error("Missing or non-regular file in pinned GitHub tree");
    registerPath(paths, destination, false);
    total += entry.size;
    if (downloads.size >= maxPayloadFiles || total > maxPayloadBytes)
      throw new Error("Pinned payload exceeds 1,000 files or 20 MiB");
    const path = destination.normalize("NFC");
    modes.set(path, entry.mode === "100755" ? 0o700 : 0o600);
    downloads.set(path, {
      path: entry.path,
      size: entry.size,
    });
  }

  for (const [path, entry] of tree) {
    if (!path.startsWith(`${source.path}/`)) continue;
    checkParents(tree, path);
    const relative = path.slice(source.path.length + 1);
    if (pathKey(relative.split("/")[0] ?? "") === pathKey(noticeDirectory))
      throw new Error("Pinned payload uses the reserved notice directory");
    if (directory(entry)) registerPath(paths, relative, true);
    else add(relative, entry);
  }
  for (const path of noticePaths) {
    checkParents(tree, path);
    add(`${noticeDirectory}/${path}`, tree.get(path));
  }
  if (!downloads.has("SKILL.md"))
    throw new Error("Pinned payload has no SKILL.md");

  const files = new Map<string, Buffer>();
  const raw = `https://raw.githubusercontent.com/${source.repository}/${source.commit}`;
  for (const [destination, { path, size }] of downloads) {
    const escaped = pathParts(path).map(encodeURIComponent).join("/");
    const bytes = await getBytes(request, `${raw}/${escaped}`, size, signal);
    if (bytes.length !== size)
      throw new Error("Pinned file size differs from GitHub tree");
    files.set(destination, bytes);
  }
  if (hashFiles(files) !== integrity)
    throw new Error("Pinned payload does not match the reviewed integrity");
  const manifest = files.get("SKILL.md");
  if (!manifest || manifestName(manifest) !== installName)
    throw new Error("SKILL.md name does not match the reviewed install name");
  return { files, modes };
}
