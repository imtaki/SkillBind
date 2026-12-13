import { createHash } from "node:crypto";
import type { Skill, Technology } from "../src/registry/schemas.ts";

export const technology = (
  id: string,
  changes: Partial<Technology> = {},
): Technology => ({
  id,
  name: id,
  category: "frontend",
  aliases: [],
  implies: [],
  recommendations: [],
  ...changes,
});

export const skill = (slug: string, changes: Partial<Skill> = {}): Skill => ({
  id: `fixtures/${slug}`,
  name: slug,
  installName: slug,
  description: "Synthetic registry fixture.",
  publisher: "Fixture",
  trust: "community",
  license: "MIT",
  source: {
    type: "github",
    repository: "fixtures/repository",
    path: `skills/${slug}`,
    commit: createHash("sha1").update(slug).digest("hex"),
  },
  integrity: `sha256-${createHash("sha256").update(slug).digest("hex")}`,
  dependencies: [],
  conflicts: [],
  noticePaths: [],
  ...changes,
});
