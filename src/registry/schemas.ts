import { z } from "zod";

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const skillId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z
  .string()
  .min(1)
  .refine((value) => value === value.trim(), "Expected trimmed text");
const deviceName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const sourcePath = z
  .string()
  .regex(/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/)
  .refine(
    (value) =>
      value
        .split("/")
        .every((part) => !part.endsWith(".") && !deviceName.test(part)),
    "Expected a portable, repository-relative path",
  );
export const unique = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .refine(
      (items) => new Set(items).size === items.length,
      "Duplicate array item",
    )
    .meta({ uniqueItems: true });

const category = z.enum([
  "frontend",
  "backend",
  "languages",
  "database",
  "orm",
  "styling",
  "testing",
  "infrastructure",
  "build",
]);
const evidenceFiles = z.enum([
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "tsconfig.json",
  "prisma/schema.prisma",
  "Dockerfile",
  "compose.yaml",
  "compose.yml",
  "docker-compose.yaml",
  "docker-compose.yml",
  "vercel.json",
  "wrangler.toml",
  "wrangler.json",
  "wrangler.jsonc",
  "turbo.json",
]);
const evidenceFacts = z.enum([
  "javascript-entry",
  "prisma-postgresql",
  "prisma-mysql",
  "prisma-sqlite",
  "prisma-mongodb",
  "shadcn-components",
  "testing-library-package",
  "kubernetes-manifest",
  "github-actions-workflow",
]);
const recommendation = z.strictObject({
  skill: skillId,
  priority: z.enum(["recommended", "optional"]),
  reason: text,
});

export const technologySchema = z.strictObject({
  id,
  name: text,
  category,
  aliases: unique(text).default([]),
  detection: z
    .strictObject({
      packages: unique(
        z.string().regex(/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/),
      ).optional(),
      files: unique(evidenceFiles).optional(),
      facts: unique(evidenceFacts).optional(),
    })
    .optional(),
  implies: unique(id).default([]),
  recommendations: z.array(recommendation).default([]),
});

export const skillSchema = z.strictObject({
  id: skillId,
  name: text,
  installName: id
    .max(64)
    .refine((value) => !deviceName.test(value), "Windows device name"),
  description: text,
  publisher: text,
  trust: z.enum(["official", "community"]),
  license: text,
  source: z.strictObject({
    type: z.literal("github"),
    repository: z
      .string()
      .regex(
        /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/,
      )
      .refine(
        (value) => !/(?:\/\.{1,2}|\.git)$/i.test(value),
        "Expected a GitHub owner/repository without a URL suffix",
      ),
    path: sourcePath,
    commit: z.string().regex(/^(?!([a-f0-9])\1{39}$)[a-f0-9]{40}$/),
  }),
  integrity: z.string().regex(/^sha256-(?!([a-f0-9])\1{63}$)[a-f0-9]{64}$/),
  noticePaths: unique(sourcePath).default([]),
  dependencies: unique(skillId).default([]),
  conflicts: unique(skillId).default([]),
});

export const historySchema = z
  .strictObject({
    id: skillId,
    revisions: z
      .array(
        z.strictObject({ skill: skillSchema, revoked: z.boolean().optional() }),
      )
      .min(1),
  })
  .superRefine(({ id, revisions }, context) => {
    for (const [index, { skill }] of revisions.entries())
      if (skill.id !== id)
        context.addIssue({
          code: "custom",
          path: ["revisions", index, "skill", "id"],
          message: "Expected the same ID as the history record",
        });
  });

export type Technology = z.infer<typeof technologySchema>;
export type Skill = z.infer<typeof skillSchema>;
export type SkillHistory = z.infer<typeof historySchema>;
