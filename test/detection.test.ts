import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { detectProject } from "../src/detection/project.ts";
import { maxInputBytes } from "../src/detection/reader.ts";
import { loadCatalog } from "../src/registry/catalog.ts";
import { snapshot, temporaryProject, write } from "./project.js";

const { technologies } = loadCatalog("registry");
const detect = (root: string) => detectProject(root, technologies);

it("keeps manual selection available and ignores parent and workspace metadata", async () => {
  const parent = await temporaryProject();
  await write(parent, "package.json", '{"dependencies":{"react":"latest"}}');
  const root = join(parent, "checkout");
  await write(
    root,
    "packages/app/package.json",
    '{"dependencies":{"vue":"latest"}}',
  );
  await write(root, ".agents/skills/foreign/SKILL.md", "An existing skill");
  const before = await snapshot(parent);
  const result = await detect(root);
  expect(result).toMatchObject({
    technologies: [],
    agents: [],
    warnings: [],
    suggestions: [],
  });
  expect(result.unknown.technologies).toHaveLength(40);
  expect(result.unknown.agents).toHaveLength(5);
  expect(await snapshot(parent)).toEqual(before);
});

it.each([
  { packages: { react: "1", vite: "1" }, expected: ["react", "vite"] },
  { packages: { vue: "1", nuxt: "1" }, expected: ["nuxt", "vue"] },
  { packages: { unrecognized: "1", "react-add-on": "1" }, expected: [] },
])(
  "matches only direct exact packages in $packages",
  async ({ packages, expected }) => {
    const root = await temporaryProject();
    await write(
      root,
      "package.json",
      JSON.stringify({ peerDependencies: packages, overrides: { next: "1" } }),
    );
    expect((await detect(root)).technologies.map(({ id }) => id)).toEqual(
      expected,
    );
  },
);

it("merges evidence for Next.js and Prisma without executing project files", async () => {
  const root = await temporaryProject();
  const script = "throw new Error('detection must never evaluate this file')";
  await write(
    root,
    "package.json",
    JSON.stringify({
      dependencies: { next: "1", pg: "1" },
      devDependencies: { prisma: "1" },
    }),
  );
  await write(root, "next.config.ts", script);
  await write(root, "prisma.config.ts", script);
  await write(root, ".env", "DATABASE_URL=private\n");
  await write(
    root,
    "prisma/schema.prisma",
    [
      '// datasource ignored { provider = "sqlite" }',
      'generator client { provider = "prisma-client-js" }',
      'datasource db { provider = "postgresql" url = env("DATABASE_URL") }',
    ].join("\n"),
  );
  const before = await snapshot(root);
  const result = await detect(root);
  expect(result.technologies).toEqual([
    {
      id: "nextjs",
      evidence: [
        {
          kind: "package",
          path: "package.json",
          name: "next",
          section: "dependencies",
        },
        { kind: "file", path: "next.config.ts" },
      ],
    },
    {
      id: "postgresql",
      evidence: [
        {
          kind: "fact",
          path: "prisma/schema.prisma",
          fact: "prisma-postgresql",
        },
      ],
    },
    {
      id: "prisma",
      evidence: [
        {
          kind: "package",
          path: "package.json",
          name: "prisma",
          section: "devDependencies",
        },
        { kind: "file", path: "prisma/schema.prisma" },
      ],
    },
  ]);
  expect(result.suggestions).toEqual([]);
  expect(result.warnings).toEqual([]);
  expect(await snapshot(root)).toEqual(before);
});

it.each(["mongodb", "mysql", "sqlite"])(
  "recognizes a literal %s provider",
  async (provider) => {
    const root = await temporaryProject();
    await write(
      root,
      "prisma/schema.prisma",
      `datasource database {\n provider = "${provider}"\n}\n`,
    );
    expect((await detect(root)).technologies.map(({ id }) => id)).toEqual(
      [provider, "prisma"].sort(),
    );
  },
);

it.each([
  'datasource db { provider = env("PRIVATE_PROVIDER") }',
  'datasource one { provider = "sqlite" }\ndatasource two { provider = "mysql" }',
  'datasource db { provider = "postgresql"',
  'datasource db { provider = "postgresql" }\n/*/',
])(
  "keeps unsupported or ambiguous provider values advisory",
  async (schema) => {
    const root = await temporaryProject();
    await write(root, "prisma/schema.prisma", schema);
    await write(
      root,
      "package.json",
      '{"optionalDependencies":{"pg":"1","mysql2":"1"}}',
    );
    const result = await detect(root);
    expect(result.technologies.map(({ id }) => id)).toEqual(["prisma"]);
    expect(result.suggestions.map(({ id }) => id)).toEqual([
      "mysql",
      "postgresql",
    ]);
    expect(result.warnings.map(({ path }) => path)).toEqual([
      "prisma/schema.prisma",
      "package.json",
    ]);
    expect(JSON.stringify(result)).not.toContain("PRIVATE_PROVIDER");
  },
);

it("reads typed signals from supported static shapes and ignores misleading files", async () => {
  const root = await temporaryProject();
  await write(
    root,
    "package.json",
    JSON.stringify({
      exports: {
        ".": {
          types: "./index.d.ts",
          import: ["./no-extension", "./index.mjs"],
        },
      },
      devDependencies: { "@testing-library/react": "1" },
    }),
  );
  await write(
    root,
    "components.json",
    '{"style":"new-york","aliases":{"components":"@/components","utils":"@/lib/utils"}}',
  );
  await write(
    root,
    "deployment.yaml",
    'config: { apiVersion: "apps/v1", kind: Deployment }',
  );
  await write(
    root,
    "k8s/deployment.yaml",
    "---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: app\n",
  );
  await write(root, ".github/workflows/ci.yml", "name: CI\n");
  await write(root, ".github/workflows/nested/ignore.yaml", "name: Nested\n");
  const result = await detect(root);
  expect(result.technologies).toEqual([
    {
      id: "github-actions",
      evidence: [
        {
          kind: "fact",
          path: ".github/workflows/ci.yml",
          fact: "github-actions-workflow",
        },
      ],
    },
    {
      id: "javascript",
      evidence: [
        {
          kind: "fact",
          path: "package.json",
          fact: "javascript-entry",
          field: "exports",
        },
      ],
    },
    {
      id: "kubernetes",
      evidence: [
        {
          kind: "fact",
          path: "k8s/deployment.yaml",
          fact: "kubernetes-manifest",
        },
      ],
    },
    {
      id: "shadcn-ui",
      evidence: [
        { kind: "fact", path: "components.json", fact: "shadcn-components" },
      ],
    },
    {
      id: "testing-library",
      evidence: [
        {
          kind: "fact",
          path: "package.json",
          fact: "testing-library-package",
          field: "devDependencies.@testing-library/react",
        },
      ],
    },
  ]);
  expect(result.warnings).toEqual([]);

  await write(
    root,
    "package.json",
    '{"main":"../outside.js","scripts":{"start":"node app.js"},"dependencies":{"@testing-library-other/react":"1","vitest":"1"}}',
  );
  await write(root, "components.json", '{"name":"An unrelated config"}');
  expect((await detect(root)).technologies.map(({ id }) => id)).toEqual([
    "github-actions",
    "kubernetes",
    "vitest",
  ]);
});

it("gives every catalog package and file signal a positive and negative fixture", async () => {
  const root = await temporaryProject();
  const indirect = await temporaryProject();
  const packages = technologies.flatMap(
    ({ detection }) => detection?.packages ?? [],
  );
  const files = technologies.flatMap(({ detection }) => detection?.files ?? []);
  const expected = technologies
    .filter(
      ({ detection }) =>
        detection?.packages?.length || detection?.files?.length,
    )
    .map(({ id }) => id);
  await write(
    root,
    "package.json",
    JSON.stringify({
      dependencies: Object.fromEntries(packages.map((name) => [name, "1"])),
    }),
  );
  await write(
    indirect,
    "package.json",
    JSON.stringify({
      dependencies: Object.fromEntries(
        packages.map((name) => [`${name}-extra`, "1"]),
      ),
    }),
  );
  for (const file of new Set(files)) {
    await write(root, file, "");
    await write(indirect, `child/${file}`, "");
  }
  expect((await detect(root)).technologies.map(({ id }) => id)).toEqual(
    expected,
  );
  expect((await detect(indirect)).technologies).toEqual([]);
});

it("keeps agent configuration markers scoped to the current project", async () => {
  const root = await temporaryProject();
  const paths = [
    ".claude/settings.json",
    ".codex/config.toml",
    ".cursor/rules/local.mdc",
    ".github/copilot-instructions.md",
    "opencode.jsonc",
  ];
  for (const path of paths)
    await write(root, path, "Agent configuration contents are not consumed");
  const result = await detect(root);
  expect(result.agents.map(({ id }) => id)).toEqual([
    "claude-code",
    "codex",
    "cursor",
    "github-copilot",
    "opencode",
  ]);
  expect(result.agents.flatMap(({ paths }) => paths)).toEqual(paths);
  expect(result.unknown.agents).toEqual([]);
  expect(result.warnings).toEqual([]);
});

it("warns on malformed and oversized data without including project values", async () => {
  const root = await temporaryProject();
  await write(
    root,
    "package.json",
    '{"dependencies":{"vite":false,"react":"1"},"peerDependencies":false}',
  );
  await write(root, "components.json", "{private-value");
  await write(root, "kubernetes.yaml", Buffer.from([0xff]));
  await write(root, "prisma/schema.prisma", Buffer.alloc(maxInputBytes + 1));
  const result = await detect(root);
  expect(result.technologies.map(({ id }) => id)).toEqual(["react"]);
  expect(result.warnings).toEqual(
    expect.arrayContaining([
      {
        path: "package.json",
        message: "Ignored non-string entries in dependencies",
      },
      { path: "components.json", message: "Expected a JSON object" },
      { path: "kubernetes.yaml", message: "Evidence is not valid UTF-8" },
      { path: "prisma/schema.prisma", message: "Evidence exceeds 1 MiB" },
    ]),
  );
  expect(JSON.stringify(result.warnings)).not.toContain("private-value");
});

it("ignores linked ancestors and fails closed on wide evidence directories", async () => {
  const root = await temporaryProject();
  const external = await temporaryProject();
  await write(
    external,
    "schema.prisma",
    'datasource db { provider = "postgresql" }',
  );
  await symlink(external, join(root, "prisma"), "junction");
  await mkdir(join(root, ".github/workflows"), { recursive: true });
  for (let i = 0; i < 129; i++)
    await write(root, `.github/workflows/test-${i}.yml`, "name: fixture");
  const result = await detect(root);
  expect(result.technologies).toEqual([]);
  expect(result.warnings).toEqual([
    {
      path: "prisma/schema.prisma",
      message: "Expected a regular project file or directory",
    },
    {
      path: ".github/workflows",
      message: "Evidence directory exceeds 128 entries",
    },
  ]);
});
