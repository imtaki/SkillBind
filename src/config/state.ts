import type { z } from "zod";
import { agentIds, agents } from "../agents/catalog.ts";
import { resolveSkills, type SkillResolution } from "../core/skills.ts";
import { desiredTargets } from "../core/targets.ts";
import { pinKey } from "../registry/pins.ts";
import type { Skill, SkillHistory } from "../registry/schemas.ts";
import {
  configSchema,
  lockSchema,
  type ProjectConfig,
  type ProjectLock,
} from "./schemas.ts";

export const configFile = "skillbind.json";
export const lockFile = "skillbind-lock.json";
export const maxStateBytes = 1024 * 1024;
const guidance =
  "Restore valid state from Git or run skillbind configure to reconcile.";

export class InvalidProjectState extends Error {}

function invalid(file: string, reason: string): never {
  throw new InvalidProjectState(`${file}: ${reason}. ${guidance}`);
}

// JSON.parse collapses duplicate object keys before the schema sees them.
function rejectDuplicateKeys(text: string) {
  const containers: (Set<string> | undefined)[] = [];
  for (const match of text.matchAll(
    /"(?:[^"\\]|\\.)*"\s*:|"(?:[^"\\]|\\.)*"|[{}[\]]/gs,
  )) {
    const token = match[0];
    if (token === "{") containers.push(new Set());
    else if (token === "[") containers.push(undefined);
    else if (token === "}" || token === "]") containers.pop();
    else if (token.endsWith(":")) {
      const key: string = JSON.parse(token.slice(0, -1));
      const keys = containers.at(-1);
      if (keys?.has(key)) throw new Error("Duplicate JSON key");
      keys?.add(key);
    }
  }
}

function parse<T>(
  file: string,
  bytes: Uint8Array | undefined,
  schema: z.ZodType<T>,
): T {
  if (!bytes) invalid(file, "State file is missing");
  if (bytes.length > maxStateBytes) invalid(file, "State file exceeds 1 MiB");
  let value: unknown;
  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    value = JSON.parse(text);
    rejectDuplicateKeys(text);
  } catch {
    invalid(file, "Expected valid UTF-8 JSON with unique keys");
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    invalid(
      file,
      field === "version" || field === "lockfileVersion"
        ? "Unsupported state version (expected version 1)"
        : "Invalid state fields",
    );
  }
  return parsed.data;
}

export const parseConfig = (bytes: Uint8Array | undefined) =>
  parse(configFile, bytes, configSchema);
export const parseLock = (bytes: Uint8Array | undefined) =>
  parse(lockFile, bytes, lockSchema);

function json(value: unknown) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function serializeConfig(config: ProjectConfig) {
  return json({
    version: config.version,
    technologies: config.technologies.toSorted(),
    agents: config.agents.toSorted(),
    skills: config.skills.toSorted(),
    excludedSkills: config.excludedSkills.toSorted(),
  });
}

export function serializeLock(lock: ProjectLock) {
  return json({
    lockfileVersion: lock.lockfileVersion,
    skills: Object.fromEntries(
      Object.keys(lock.skills)
        .sort()
        .map((id) => {
          const entry = lock.skills[id];
          if (!entry) invalid(lockFile, `Missing skill ${id}`);
          const { type, repository, path, commit } = entry.source;
          return [
            id,
            {
              name: entry.name,
              source: { type, repository, path, commit },
              integrity: entry.integrity,
              dependencies: entry.dependencies.toSorted(),
              targets: entry.targets.toSorted(),
            },
          ];
        }),
    ),
  });
}

export function lockFor(
  config: ProjectConfig,
  resolution: SkillResolution,
): ProjectLock {
  const skills: ProjectLock["skills"] = {};
  for (const { path, skill } of desiredTargets(resolution, config.agents)) {
    const entry = skills[skill.id] ?? {
      name: skill.installName,
      source: skill.source,
      integrity: skill.integrity,
      dependencies: skill.dependencies,
      targets: [],
    };
    entry.targets.push(path);
    skills[skill.id] = entry;
  }
  return { lockfileVersion: 1, skills };
}

export type ApprovedHistory = ReadonlyMap<
  string,
  Readonly<SkillHistory["revisions"]>
>;

function matches(entry: ProjectLock["skills"][string], skill: Skill) {
  return pinKey({ ...entry, installName: entry.name }) === pinKey(skill);
}

export function validateLock(
  config: ProjectConfig,
  lock: ProjectLock,
  catalog: ReadonlyMap<string, Skill>,
  history?: ApprovedHistory,
) {
  const locked = new Map<string, Skill>();
  const revoked = new Set<string>();
  for (const [id, entry] of Object.entries(lock.skills)) {
    const historical = history
      ?.get(id)
      ?.find(({ skill }) => matches(entry, skill));
    const current = catalog.get(id);
    const approved =
      historical?.skill ??
      (current && matches(entry, current) ? current : undefined);
    if (!approved)
      invalid(
        lockFile,
        `Unknown approved pin for ${id}. Use a compatible SkillBind version`,
      );
    if (historical?.revoked) revoked.add(id);
    locked.set(id, approved);
  }

  let resolution: SkillResolution;
  try {
    resolution = resolveSkills(locked, config.skills, config.excludedSkills);
  } catch {
    invalid(lockFile, "Missing skills or incompatible locked dependency graph");
  }
  if (resolution.issues.length > 0)
    invalid(
      lockFile,
      "Locked skills conflict with each other or the configured exclusions",
    );
  if (resolution.ordered.length !== locked.size)
    invalid(lockFile, "Lock contains skills unreachable from configured roots");
  if (serializeLock(lockFor(config, resolution)) !== serializeLock(lock))
    invalid(
      lockFile,
      "Locked dependencies or destinations do not match approved state",
    );
  return { resolution, revoked };
}

// A manually edited config cannot establish ownership of prior destinations.
export function readLockedSelection(
  config: ProjectConfig,
  lock: ProjectLock,
  catalog: ReadonlyMap<string, Skill>,
  history: ApprovedHistory | undefined,
  reconcile: boolean,
) {
  try {
    const { resolution, revoked } = validateLock(
      config,
      lock,
      catalog,
      history,
    );
    return {
      resolution,
      revoked,
      owned: desiredTargets(resolution, config.agents),
      ambiguous: [],
    };
  } catch (error) {
    if (!reconcile) throw error;
  }

  // Check that every old entry could belong to one coherent approved graph.
  // Destinations from this check are for display only.
  const first = Object.values(lock.skills)[0];
  const oldAgents = first
    ? agentIds.filter((id) =>
        first.targets.includes(`${agents[id].root}/${first.name}`),
      )
    : config.agents;
  if (!oldAgents.length) invalid(lockFile, "Unrecognized locked destinations");
  const oldSelection = {
    ...config,
    agents: oldAgents,
    skills: Object.keys(lock.skills),
    excludedSkills: [],
  };
  const { resolution, revoked } = validateLock(
    oldSelection,
    lock,
    catalog,
    history,
  );
  return {
    resolution,
    revoked,
    owned: [],
    ambiguous: desiredTargets(resolution, oldAgents),
  };
}

export function resolveWithLockedPins(
  config: ProjectConfig,
  catalog: ReadonlyMap<string, Skill>,
  previous?: SkillResolution,
  advance?: ReadonlySet<string>,
) {
  const pins = new Map(catalog);
  for (const skill of previous?.ordered ?? [])
    if (!advance?.has(skill.id) || !catalog.has(skill.id))
      pins.set(skill.id, skill);
  return resolveSkills(pins, config.skills, config.excludedSkills);
}
