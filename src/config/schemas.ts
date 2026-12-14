import { z } from "zod";
import { agentIds, agents } from "../agents/catalog.ts";
import { skillSchema, technologySchema, unique } from "../registry/schemas.ts";

const skillId = skillSchema.shape.id;
const roots = [...new Set(Object.values(agents).map(({ root }) => root))];

export const configSchema = z
  .strictObject({
    version: z.literal(1),
    technologies: unique(technologySchema.shape.id),
    agents: unique(z.enum(agentIds)).min(1),
    skills: unique(skillId),
    excludedSkills: unique(skillId),
  })
  .refine(
    ({ skills, excludedSkills }) => {
      const excluded = new Set(excludedSkills);
      return skills.every((id) => !excluded.has(id));
    },
    { path: ["excludedSkills"], message: "Selected skills cannot be excluded" },
  );

export const lockSchema = z.strictObject({
  lockfileVersion: z.literal(1),
  skills: z.record(
    skillId,
    z.strictObject({
      name: skillSchema.shape.installName,
      source: skillSchema.shape.source,
      integrity: skillSchema.shape.integrity,
      dependencies: unique(skillId),
      targets: unique(
        z.templateLiteral([z.enum(roots), "/", skillSchema.shape.installName]),
      ).min(1),
    }),
  ),
});

export type ProjectConfig = z.infer<typeof configSchema>;
export type ProjectLock = z.infer<typeof lockSchema>;
