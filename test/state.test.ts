import { expect, it } from "vitest";
import type { ProjectConfig } from "../src/config/schemas.ts";
import {
  lockFor,
  maxStateBytes,
  parseConfig,
  parseLock,
  resolveWithLockedPins,
  serializeConfig,
  serializeLock,
  validateLock,
} from "../src/config/state.ts";
import { desiredTargets } from "../src/core/targets.ts";
import { skill } from "./catalog-fixtures.ts";

const base = skill("base");
const guide = skill("guide", { dependencies: [base.id] });
const catalog = new Map([base, guide].map((entry) => [entry.id, entry]));
const config: ProjectConfig = {
  version: 1,
  technologies: ["typescript", "nextjs"],
  agents: ["cursor", "codex", "claude-code"],
  skills: [guide.id],
  excludedSkills: [],
};
const locked = () => lockFor(config, resolveWithLockedPins(config, catalog));

it("round-trips canonical state and keeps explicit roots distinct from dependencies", () => {
  const configText = serializeConfig(config);
  const lockText = serializeLock(locked());
  expect(configText).toBe(`{
  "version": 1,
  "technologies": [
    "nextjs",
    "typescript"
  ],
  "agents": [
    "claude-code",
    "codex",
    "cursor"
  ],
  "skills": [
    "fixtures/guide"
  ],
  "excludedSkills": []
}
`);
  const parsedConfig = parseConfig(Buffer.from(configText));
  const parsedLock = parseLock(Buffer.from(lockText));
  expect(serializeConfig(parsedConfig)).toBe(configText);
  expect(serializeLock(parsedLock)).toBe(lockText);
  expect(Object.keys(parsedLock.skills)).toEqual([base.id, guide.id]);
  expect(parsedLock.skills[base.id]?.targets).toEqual([
    ".agents/skills/base",
    ".claude/skills/base",
  ]);
  expect(
    validateLock(parsedConfig, parsedLock, catalog).resolution,
  ).toMatchObject({
    roots: [guide.id],
    ordered: [base, guide],
  });
});

it("rejects malformed or ambiguous state before it can establish ownership", () => {
  const bytes = Buffer.from(serializeConfig(config));
  expect(() => parseConfig(undefined)).toThrow(/missing.*Restore valid state/);
  expect(() => parseLock(undefined)).toThrow(/missing.*Restore valid state/);
  expect(() => parseConfig(Buffer.alloc(maxStateBytes + 1))).toThrow(
    /exceeds 1 MiB/,
  );
  expect(() => parseConfig(Buffer.concat([bytes, Buffer.of(0xff)]))).toThrow(
    /UTF-8/,
  );
  expect(() =>
    parseConfig(
      Buffer.from(
        serializeConfig(config).replace('"version": 1', '"version": 2'),
      ),
    ),
  ).toThrow(/Unsupported state version/);
  expect(() =>
    parseLock(Buffer.from('{"lockfileVersion":3,"skills":{}}')),
  ).toThrow(/Unsupported state version/);
  expect(() =>
    parseConfig(
      Buffer.from(
        serializeConfig(config).replace(
          '"version": 1',
          '"version": 2, "\\u0076ersion": 1',
        ),
      ),
    ),
  ).toThrow(/unique keys/);

  for (const change of [
    { technologies: ["nextjs", "nextjs"] },
    { agents: [] },
    { agents: ["custom"] },
    { skills: ["guide"] },
    { excludedSkills: [guide.id] },
    { destination: "/tmp/example" },
  ]) {
    expect(() =>
      parseConfig(Buffer.from(JSON.stringify({ ...config, ...change }))),
    ).toThrow(/Invalid state fields/);
  }
  for (const path of [
    ".agents/skills/../other",
    ".claude/skills/guide:stream",
    "outside/skills/guide",
    "/.agents/skills/guide",
  ]) {
    const lock = locked();
    const entry = lock.skills[guide.id];
    if (!entry) throw new Error("Missing locked fixture");
    const skills = {
      ...lock.skills,
      [guide.id]: { ...entry, targets: [path] },
    };
    expect(() =>
      parseLock(Buffer.from(JSON.stringify({ ...lock, skills }))),
    ).toThrow(/Invalid state fields/);
  }
});

it("validates exact approved edges and derived destinations, including closure membership", () => {
  const missing = locked();
  delete missing.skills[base.id];
  expect(() => validateLock(config, missing, catalog)).toThrow(
    /Missing skills/,
  );
  const extra = skill("extra");
  const expanded = new Map([...catalog, [extra.id, extra]]);
  const expandedConfig = { ...config, skills: [...config.skills, extra.id] };
  const unreachable = lockFor(
    expandedConfig,
    resolveWithLockedPins(expandedConfig, expanded),
  );
  expect(() => validateLock(config, unreachable, expanded)).toThrow(
    /unreachable/,
  );

  for (const changes of [
    { dependencies: [] },
    { targets: [".agents/skills/guide"] },
    { targets: [".agents/skills/base", ".claude/skills/guide"] },
  ]) {
    const lock = locked();
    Object.assign(lock.skills[guide.id] ?? {}, changes);
    expect(() => validateLock(config, lock, catalog)).toThrow(
      /dependencies or destinations/,
    );
  }
});

it("requires approved history for exact restoration and preserves unrelated pins", () => {
  const newBase = skill("new-base", {
    id: base.id,
    installName: base.installName,
  });
  const extra = skill("extra", { dependencies: [base.id] });
  const updated = new Map(
    [newBase, guide, extra].map((entry) => [entry.id, entry]),
  );
  const lock = locked();
  expect(() => validateLock(config, lock, updated)).toThrow(
    /Unknown approved pin.*compatible SkillBind/,
  );
  const history = new Map([[base.id, [{ skill: base }]]]);
  const { resolution } = validateLock(config, lock, updated, history);
  const added = resolveWithLockedPins(
    { ...config, skills: [guide.id, extra.id] },
    updated,
    resolution,
  );
  expect(added.ordered).toEqual([base, extra, guide]);
  const removed = resolveWithLockedPins(
    { ...config, skills: [extra.id] },
    updated,
    added,
  );
  expect(removed.ordered).toEqual([base, extra]);
  expect(desiredTargets(resolution, config.agents)[0]?.skill).toBe(base);
  expect(
    validateLock(
      config,
      lock,
      updated,
      new Map([[base.id, [{ skill: base, revoked: true }]]]),
    ).revoked,
  ).toEqual(new Set([base.id]));
});
