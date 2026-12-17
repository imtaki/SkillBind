import type { Skill, SkillHistory, Technology } from "./schemas.ts";

type Pin = Pick<Skill, "installName" | "source" | "integrity">;

export function pinKey({ installName, source, integrity }: Pin) {
  return JSON.stringify([
    installName,
    source.type,
    source.repository,
    source.path,
    source.commit,
    integrity,
  ]);
}

export type CatalogBundle = {
  technologies: Technology[];
  skills: Skill[];
  history: SkillHistory[];
};
