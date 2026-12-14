import { link, mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { inspectProject } from "../src/installer/filesystem.ts";
import { stageGitHub } from "../src/installer/github.ts";
import {
  diffFiles,
  fileHashes,
  hashFiles,
  maxPayloadBytes,
} from "../src/installer/payload.ts";
import { skill } from "./catalog-fixtures.ts";
import { snapshot, temporaryProject, write } from "./project.ts";

const manifest = Buffer.from("---\nname: guide\n---\n");
const binary = Buffer.of(0, 255, 1);
const hidden = Buffer.from("north\r\n");
const resources = new Map([
  ["refs/café.bin", binary],
  ["SKILL.md", manifest],
  [".hidden", hidden],
]);
const golden =
  "sha256-4571c9b8114af59cc49704f90d56ed9b8b280567be866ae1d03ec5452fb81049";

it("matches independent golden bytes and normalizes paths before hashing and diffing", () => {
  expect(hashFiles(resources)).toBe(golden);
  const changed = new Map([
    [".hidden", Buffer.from("north\n")],
    ["refs/cafe\u0301.bin", binary],
    ["extra", Buffer.of(0)],
  ]);
  expect(hashFiles(changed)).not.toBe(golden);
  expect(diffFiles(fileHashes(resources), fileHashes(changed))).toEqual([
    { path: ".hidden", change: "modified" },
    { path: "SKILL.md", change: "removed" },
    { path: "extra", change: "added" },
  ]);
});

it("rejects duplicate normalized names, collisions through parents, and non-portable paths", () => {
  for (const names of [
    ["refs/café.bin", "refs/cafe\u0301.bin"],
    ["Refs/one", "refs/two"],
    ["Straße", "STRAẞE"],
    ["a", "a/child"],
    ["../outside"],
    ["NUL.txt"],
    ["NUL .txt"],
    ["refs/COM¹"],
    ["C:stream"],
    ["refs/space "],
    ["refs\\file"],
    ["/absolute"],
  ]) {
    expect(() =>
      hashFiles(new Map(names.map((path) => [path, binary]))),
    ).toThrow(/unsafe|colliding/i);
  }
});

it("reads exact copies independently and sees extra files, ambiguous spelling and links", async () => {
  const root = await temporaryProject();
  const path = ".agents/skills/guide";
  const other = ".claude/skills/guide";
  for (const target of [path, other]) {
    for (const [file, contents] of resources)
      await write(root, `${target}/${file}`, contents);
    await mkdir(join(root, target, "empty"));
  }
  const project = await inspectProject(root);
  expect((await project.readTree(path))?.integrity).toBe(golden);
  expect((await project.readTree(other))?.integrity).toBe(golden);
  expect(await project.readTree(".agents/skills/missing")).toBeUndefined();
  await write(root, `${path}/extra`, "user file");
  expect((await project.readTree(path))?.integrity).not.toBe(golden);
  expect((await project.readTree(other))?.integrity).toBe(golden);
  await expect(project.readTree(".agents/skills/GUIDE")).rejects.toThrow(
    /Ambiguous/,
  );
  const outside = await temporaryProject();
  await symlink(outside, join(root, ".agents/skills/linked"), "junction");
  await expect(project.readTree(".agents/skills/linked")).rejects.toThrow(
    /Unsafe/,
  );
  await link(join(root, path, "SKILL.md"), join(root, path, "hardlink"));
  await expect(project.readTree(path)).rejects.toThrow(/Unsafe/);
});

const treeSha = "691272480426f78a0138979dd3ce63b77f706feb";
const directory = (path: string) => ({ path, mode: "040000", type: "tree" });
const blob = (path: string, size: number) => ({
  path,
  mode: "100644",
  type: "blob",
  size,
});
const notice = Buffer.from("Fixture notice");
const revision = skill("guide", {
  integrity: hashFiles(
    new Map([...resources, [".skillbind-notices/LICENSE", notice]]),
  ),
  noticePaths: ["LICENSE"],
});
const tree = [
  directory("skills"),
  directory("skills/guide"),
  directory("skills/guide/refs"),
  ...[...resources].map(([path, bytes]) => ({
    ...blob(`skills/guide/${path}`, bytes.length),
    mode: path.endsWith(".bin") ? "100755" : "100644",
  })),
  blob("LICENSE", notice.length),
];

function githubFixture(
  entries = tree,
  options: { truncated?: boolean; manifest?: Buffer; commit?: string } = {},
) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith(`/git/commits/${revision.source.commit}`))
      return Response.json({
        sha: options.commit ?? revision.source.commit,
        tree: { sha: treeSha },
      });
    if (path.endsWith(`/git/trees/${treeSha}`))
      return Response.json({
        sha: treeSha,
        truncated: options.truncated ?? false,
        tree: entries,
      });
    if (path.endsWith("/LICENSE")) return new Response(new Uint8Array(notice));
    const name = decodeURIComponent(path.split("/skills/guide/")[1] ?? "");
    const bytes =
      name === "SKILL.md"
        ? (options.manifest ?? manifest)
        : resources.get(name);
    return bytes
      ? new Response(new Uint8Array(bytes))
      : new Response(null, { status: 404 });
  });
}

it("stages complete reviewed bytes with notices using only credentialless pinned GitHub URLs", async () => {
  const request = githubFixture();
  const root = await temporaryProject();
  const before = await snapshot(root);
  const payload = await stageGitHub(revision, request);
  expect(payload.modes.get("refs/café.bin")).toBe(0o700);
  expect(payload.modes.get("SKILL.md")).toBe(0o600);
  expect(payload.files).toEqual(
    new Map([...resources, [".skillbind-notices/LICENSE", notice]]),
  );
  expect(await snapshot(root)).toEqual(before);
  expect(request.mock.calls.map(([url]) => String(url))).toEqual([
    `https://api.github.com/repos/fixtures/repository/git/commits/${revision.source.commit}`,
    `https://api.github.com/repos/fixtures/repository/git/trees/${treeSha}?recursive=1`,
    ...["refs/caf%C3%A9.bin", "SKILL.md", ".hidden", "LICENSE"].map(
      (path) =>
        `https://raw.githubusercontent.com/fixtures/repository/${revision.source.commit}/${path === "LICENSE" ? "" : "skills/guide/"}${path}`,
    ),
  ]);
  for (const [, init] of request.mock.calls)
    expect(init).toMatchObject({
      redirect: "error",
      credentials: "omit",
      signal: expect.any(AbortSignal),
    });
});

it("fails closed on unavailable, truncated, unsafe, oversized or tampered pinned content", async () => {
  for (const [request, expected] of [
    [githubFixture(tree, { commit: treeSha }), /exact pinned commit/],
    [githubFixture(tree, { truncated: true }), /complete pinned tree/],
    [
      githubFixture([
        ...tree,
        { ...blob("skills/guide/link", 1), mode: "120000" },
      ]),
      /non-regular/,
    ],
    [
      githubFixture([
        ...tree,
        { path: "skills/guide/module", mode: "160000", type: "commit" },
      ]),
      /non-regular/,
    ],
    [
      githubFixture([...tree, blob("skills/guide/.skillbind-notices", 1)]),
      /reserved notice/,
    ],
    [
      githubFixture([...tree, blob("skills/guide/oversize", maxPayloadBytes)]),
      /exceeds/,
    ],
    [
      githubFixture(tree, { manifest: Buffer.from("---\nname: other\n---\n") }),
      /integrity/,
    ],
    [
      vi.fn<typeof fetch>(async () => new Response(null, { status: 404 })),
      /HTTP 404/,
    ],
  ] as const) {
    await expect(stageGitHub(revision, request)).rejects.toThrow(expected);
  }
  const incorrectName = Buffer.from("---\nname: other\n---\n");
  const files = new Map([...resources, [".skillbind-notices/LICENSE", notice]]);
  files.set("SKILL.md", incorrectName);
  await expect(
    stageGitHub(
      { ...revision, integrity: hashFiles(files) },
      githubFixture(tree, { manifest: incorrectName }),
    ),
  ).rejects.toThrow(/reviewed install name/);
  const dotenv = githubFixture([...tree, blob("skills/guide/refs/.ENV", 1)]);
  await expect(stageGitHub(revision, dotenv)).rejects.toThrow(/Unsafe/);
  expect(dotenv).toHaveBeenCalledTimes(2);
  const cancelled = githubFixture();
  await expect(
    stageGitHub(revision, cancelled, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(cancelled).not.toHaveBeenCalled();
});
