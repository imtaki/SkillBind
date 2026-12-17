import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { z } from "zod";
import { pinKey } from "./pins.ts";
import {
  historySchema,
  type Skill,
  skillSchema,
  type Technology,
  technologySchema,
} from "./schemas.ts";

type Definition<T> = { file: string; value: T };

function invalid(file: string, field: string, message: string): never {
  throw new Error(`${file}${field ? ` [${field}]` : ""}: ${message}`);
}

function readDefinitions<T extends { id: string }>(
  root: string,
  directory: string,
  schema: z.ZodType<T>,
) {
  const folder = join(root, directory);
  const stat = lstatSync(folder, { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory())
    invalid(directory, "", "Expected a definition directory");

  const definitions: Definition<T>[] = [];
  for (const group of readdirSync(folder, { withFileTypes: true })) {
    const groupPath = `${directory}/${group.name}`;
    if (!group.isDirectory())
      invalid(groupPath, "", "Expected a definition directory");
    for (const entry of readdirSync(join(root, groupPath), {
      withFileTypes: true,
    })) {
      const file = `${groupPath}/${entry.name}`;
      if (!entry.isFile() || !entry.name.endsWith(".json"))
        invalid(file, "", "Expected a regular JSON file");

      let raw: unknown;
      try {
        raw = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(
            readFileSync(join(root, file)),
          ),
        );
      } catch (error) {
        invalid(
          file,
          "",
          error instanceof Error ? error.message : "Unable to read definition",
        );
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          parsed.error.issues
            .map(
              (issue) =>
                `${file} [${issue.path.join(".") || "$"}]: ${issue.message}`,
            )
            .join("\n"),
        );
      }
      definitions.push({ file, value: parsed.data });
    }
  }
  return definitions.sort((a, b) =>
    a.value.id < b.value.id ? -1 : a.value.id > b.value.id ? 1 : 0,
  );
}

function index<T extends { id: string }>(definitions: Definition<T>[]) {
  const entries = new Map<string, Definition<T>>();
  for (const definition of definitions) {
    const {
      file,
      value: { id },
    } = definition;
    if (entries.has(id)) invalid(file, "id", `Duplicate ID ${id}`);
    entries.set(id, definition);
  }
  return entries;
}

function validateGraph<T extends { id: string }>(
  entries: Map<string, Definition<T>>,
  field: keyof T & string,
  edges: (entry: T) => string[],
) {
  const closures = new Map<string, Set<string>>();
  const active = new Set<string>();

  function visit(entry: Definition<T>): Set<string> {
    const id = entry.value.id;
    const known = closures.get(id);
    if (known) return known;
    active.add(id);
    const closure = new Set([id]);
    for (const [position, dependency] of edges(entry.value).entries()) {
      const path = `${field}.${position}`;
      const next = entries.get(dependency);
      if (!next) invalid(entry.file, path, `Unknown ID ${dependency}`);
      if (active.has(dependency))
        invalid(
          entry.file,
          path,
          `Cycle: ${[...active, dependency].join(" -> ")}`,
        );
      for (const member of visit(next)) closure.add(member);
    }
    active.delete(id);
    closures.set(id, closure);
    return closure;
  }

  for (const entry of entries.values()) visit(entry);
  return closures;
}

export function loadCatalog(root: string) {
  const technologies = readDefinitions(root, "technologies", technologySchema);
  const skills = readDefinitions(root, "skills", skillSchema);
  const history = readDefinitions(root, "history", historySchema);
  const technologyById = index(technologies);
  const skillById = index(skills);
  const historyById = index(history);
  const aliases = new Map<string, Technology>();
  const installs = new Map<string, Skill>();

  for (const { file, value } of technologies) {
    if (file !== `technologies/${value.category}/${value.id}.json`)
      invalid(
        file,
        "category/id",
        `Expected ${value.category}/${value.id}.json`,
      );
    for (const [key, name] of [
      ["id", value.id],
      ["name", value.name],
      ...value.aliases.map((alias, i) => [`aliases.${i}`, alias] as const),
    ] as const) {
      const normalized = name.normalize("NFC").toLowerCase();
      const existing = aliases.get(normalized);
      if (existing && existing.id !== value.id)
        invalid(
          file,
          key,
          `Ambiguous alias ${name} also matches ${existing.id}`,
        );
      aliases.set(normalized, value);
    }
    for (const [i, recommendation] of value.recommendations.entries()) {
      if (!skillById.has(recommendation.skill))
        invalid(
          file,
          `recommendations.${i}.skill`,
          `Unknown ID ${recommendation.skill}`,
        );
    }
  }

  for (const { file, value } of skills) {
    if (file !== `skills/${value.id}.json`)
      invalid(file, "id", `Expected skills/${value.id}.json`);
    const existing = installs.get(value.installName);
    if (existing)
      invalid(
        file,
        "installName",
        `Destination name collides with ${existing.id}`,
      );
    installs.set(value.installName, value);
    for (const [i, conflict] of value.conflicts.entries()) {
      if (conflict === value.id || !skillById.has(conflict))
        invalid(file, `conflicts.${i}`, `Invalid conflict ${conflict}`);
    }
  }

  for (const { file, value } of history) {
    if (file !== `history/${value.id}.json`)
      invalid(file, "id", `Expected history/${value.id}.json`);
    const current = skillById.get(value.id)?.value;
    const pins = new Set(current ? [pinKey(current)] : []);
    for (const [position, { skill }] of value.revisions.entries()) {
      const field = `revisions.${position}.skill`;
      const pin = pinKey(skill);
      if (pins.has(pin))
        invalid(
          file,
          field,
          "Pin already exists in current or historical skills",
        );
      pins.add(pin);
      for (const kind of ["dependencies", "conflicts"] as const) {
        for (const [index, id] of skill[kind].entries()) {
          if (id === skill.id || (!skillById.has(id) && !historyById.has(id)))
            invalid(
              file,
              `${field}.${kind}.${index}`,
              `Invalid reference ${id}`,
            );
        }
      }
    }
    // Historical edges describe specific revisions, so validating their union
    // as a graph would conflate locks from different points in time.
    value.revisions.sort(({ skill: a }, { skill: b }) => {
      const left = pinKey(a);
      const right = pinKey(b);
      return left < right ? -1 : left > right ? 1 : 0;
    });
  }

  validateGraph(technologyById, "implies", (value) => value.implies);
  const closures = validateGraph(
    skillById,
    "dependencies",
    (value) => value.dependencies,
  );
  for (const { file, value } of skills) {
    const closure = closures.get(value.id);
    if (!closure) continue;
    for (const id of closure) {
      const conflict = skillById
        .get(id)
        ?.value.conflicts.find((other) => closure.has(other));
      if (conflict)
        invalid(
          file,
          "dependencies",
          `Impossible closure: ${id} conflicts with ${conflict}`,
        );
    }
  }

  return {
    technologies: technologies.map(({ value }) => value),
    skills: skills.map(({ value }) => value),
    history: history.map(({ value }) => value),
    technologyById: new Map(technologies.map(({ value }) => [value.id, value])),
    skillById: new Map(skills.map(({ value }) => [value.id, value])),
    technologiesByAlias: aliases,
  };
}
