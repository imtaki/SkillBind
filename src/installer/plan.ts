import { randomUUID } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ProjectConfig } from "../config/schemas.ts";
import {
  type ApprovedHistory,
  configFile,
  InvalidProjectState,
  lockFile,
  lockFor,
  maxStateBytes,
  parseConfig,
  parseLock,
  readLockedSelection,
  resolveWithLockedPins,
  serializeConfig,
  serializeLock,
  validateLock,
} from "../config/state.ts";
import {
  desiredTargets,
  planTargets,
  type TargetObservation,
} from "../core/targets.ts";
import type { Skill } from "../registry/schemas.ts";
import { inspectProject, type ProjectFiles } from "./filesystem.ts";
import { stageGitHub } from "./github.ts";
import {
  diffFiles,
  fileHashes,
  hashFiles,
  maxPayloadBytes,
  type Payload,
} from "./payload.ts";

export type PlanOptions = {
  cwd: string;
  catalog: ReadonlyMap<string, Skill>;
  history?: ApprovedHistory;
  intent:
    | { kind: "install" }
    | { kind: "configure"; config: ProjectConfig }
    | { kind: "update"; advance: ReadonlySet<string> };
  expectedState?: StateSnapshot;
  decisions?: ReadonlyMap<string, "adopt" | "backup">;
  stage?: (skill: Skill, signal?: AbortSignal) => Promise<Payload>;
  recoveryHome?: string;
  signal?: AbortSignal;
};

type StateSnapshot = readonly [Buffer | undefined, Buffer | undefined];

async function readState(project: ProjectFiles) {
  const read = async (path: string) => {
    try {
      return await project.readFile(path, maxStateBytes);
    } catch (error) {
      throw new InvalidProjectState(
        `Unable to read ${path} safely. Check the project state files.`,
        { cause: error },
      );
    }
  };
  return Promise.all([read(configFile), read(lockFile)]);
}

export async function inspectSelection(
  cwd: string,
  catalog: ReadonlyMap<string, Skill>,
  history?: ApprovedHistory,
  reconcile = true,
) {
  const project = await inspectProject(cwd);
  const [config, lock] = await readState(project);
  const bytes: StateSnapshot = [config?.bytes, lock?.bytes];
  const saved = config || lock ? parseConfig(config?.bytes) : undefined;
  const previous =
    saved && lock
      ? readLockedSelection(
          saved,
          parseLock(lock.bytes),
          catalog,
          history,
          reconcile,
        )
      : undefined;
  return {
    root: project.root,
    bytes,
    config: saved,
    previous: previous?.resolution,
    revoked: previous?.revoked,
  };
}

const isWithin = (root: string, path: string) => {
  const child = relative(root, path);
  return child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child);
};

function description(skill?: Skill) {
  return (
    skill &&
    Object.freeze({
      id: skill.id,
      commit: skill.source.commit,
      repository: skill.source.repository,
      integrity: skill.integrity,
      dependencies: Object.freeze(skill.dependencies.toSorted()),
    })
  );
}

export async function preparePlan(options: PlanOptions) {
  const { intent, catalog, history, signal } = options;
  signal?.throwIfAborted();
  const project = await inspectProject(options.cwd);
  const stateBytes = await readState(project);
  const [configBytes, lockBytes] = stateBytes.map((entry) => entry?.bytes);
  if (
    options.expectedState?.some((bytes, index) => {
      const current = stateBytes[index]?.bytes;
      return bytes ? !current?.equals(bytes) : current !== undefined;
    })
  )
    throw new InvalidProjectState(
      "Project state changed while preparing the plan. Run the command again.",
    );
  const savedConfig =
    configBytes || lockBytes || intent.kind !== "configure"
      ? parseConfig(configBytes)
      : undefined;
  const savedLock =
    lockBytes || intent.kind !== "configure" ? parseLock(lockBytes) : undefined;
  const saved =
    savedConfig && savedLock
      ? readLockedSelection(
          savedConfig,
          savedLock,
          catalog,
          history,
          intent.kind === "configure",
        )
      : undefined;
  const configuration =
    intent.kind === "configure"
      ? parseConfig(Buffer.from(JSON.stringify(intent.config)))
      : parseConfig(configBytes);
  const desired =
    intent.kind === "install" && saved
      ? saved.resolution
      : resolveWithLockedPins(
          configuration,
          catalog,
          saved?.resolution,
          intent.kind === "update" ? intent.advance : undefined,
        );
  const nextLock = lockFor(configuration, desired);
  const { revoked } = validateLock(configuration, nextLock, catalog, history);
  const before = saved?.owned ?? [];
  const after = desiredTargets(desired, configuration.agents);

  const observed = new Map<string, TargetObservation>();
  const identities = new Map<string, BigIntStats>();
  const originalModes = new Map<string, ReadonlyMap<string, number>>();
  const originalFiles = new Map<string, ReturnType<typeof fileHashes>>();
  for (const path of new Set(
    [...before, ...after].map((target) => target.path),
  )) {
    signal?.throwIfAborted();
    try {
      const current = await project.readTree(path);
      if (current) {
        observed.set(path, { kind: "present", integrity: current.integrity });
        identities.set(path, current.stat);
        originalModes.set(path, current.modes);
        originalFiles.set(path, fileHashes(current.files));
      } else {
        observed.set(path, { kind: "missing" });
      }
    } catch {
      observed.set(path, {
        kind: "unsafe",
        detail: "Unable to verify target ancestry and files",
      });
    }
  }
  const pendingDecisions = new Map<string, "adopt" | "backup">(
    options.decisions,
  );
  const home = resolve(options.recoveryHome ?? homedir());
  const recoveryHome = [...pendingDecisions.values()].includes("backup")
    ? await realpath(home)
    : home;
  const recoveryRun = join(recoveryHome, ".skillbind-recovery", randomUUID());
  const operations = planTargets(before, after, observed).map((target) => {
    const decision = pendingDecisions.get(target.path);
    pendingDecisions.delete(target.path);
    const adoptable = target.action === "adopt";
    const replaceable =
      target.action === "conflict" &&
      (target.reason === "modified" ||
        ((target.reason === "unmanaged" || target.reason === "ownership") &&
          target.desired !== undefined));
    if (decision && !(decision === "adopt" ? adoptable : replaceable))
      throw new Error(`The conflict decision does not apply to ${target.path}`);
    const blockedRevision =
      target.desired &&
      revoked.has(target.desired.skill.id) &&
      target.action !== "unchanged";
    const backup =
      decision === "backup" && !blockedRevision
        ? join(recoveryRun, target.path)
        : undefined;
    if (backup && isWithin(project.root, backup))
      throw new Error("The recovery location must be outside the project");
    const action = blockedRevision
      ? "conflict"
      : backup
        ? target.desired
          ? "replace-with-backup"
          : "remove-with-backup"
        : target.action;
    return {
      ...target,
      identity: identities.get(target.path),
      modes: originalModes.get(target.path),
      action,
      reason: blockedRevision ? "revoked" : target.reason,
      blocked: Boolean(
        blockedRevision ||
          (action === "adopt" && !decision) ||
          action === "conflict",
      ),
      backup,
    } as const;
  });
  if (pendingDecisions.size)
    throw new Error("A conflict decision names a target outside this plan");

  const stage =
    options.stage ?? ((skill, signal) => stageGitHub(skill, fetch, signal));
  const payloads = new Map<string, Payload>();
  const stagedBySkill = new Map<Skill, Payload>();
  const stagedHashes = new Map<Skill, ReturnType<typeof fileHashes>>();
  let total = 0;
  const safeToRetrieve = !operations.some(
    ({ reason }) => reason === "unsafe" || reason === "revoked",
  );
  if (safeToRetrieve) {
    for (const target of operations) {
      signal?.throwIfAborted();
      const skill = target.desired?.skill;
      if (!skill || target.action === "unchanged" || target.action === "adopt")
        continue;
      let payload = stagedBySkill.get(skill);
      if (!payload) {
        const retrieved = await stage(skill, signal);
        if (hashFiles(retrieved.files) !== skill.integrity)
          throw new Error(
            `Staged integrity differs from the approved pin for ${skill.id}`,
          );
        const files = new Map<string, Buffer>(
          [...retrieved.files].map(([path, bytes]) => {
            total += bytes.length;
            if (total > 4 * maxPayloadBytes)
              throw new Error("Plan exceeds 80 MiB of staged payloads");
            return [path.normalize("NFC"), Buffer.from(bytes)];
          }),
        );
        payload = { files, modes: new Map(retrieved.modes) };
        stagedBySkill.set(skill, payload);
        stagedHashes.set(skill, fileHashes(files));
      }
      payloads.set(target.path, payload);
    }
  }

  const state = [
    {
      path: configFile,
      before: configBytes,
      identity: stateBytes[0]?.stat,
      text: serializeConfig(configuration),
      previous: savedConfig && serializeConfig(savedConfig),
    },
    {
      path: lockFile,
      before: lockBytes,
      identity: stateBytes[1]?.stat,
      text: serializeLock(nextLock),
      previous: savedLock && serializeLock(savedLock),
    },
  ].map(({ path, before, identity, text, previous }) => {
    const after = previous === text && before ? before : Buffer.from(text);
    if (after.length > maxStateBytes) throw new Error(`${path} exceeds 1 MiB`);
    return { path, before, after, identity };
  });
  const changes = operations.map(
    ({
      path,
      previous,
      desired,
      action,
      reason,
      blocked,
      backup,
      observed,
    }) => {
      const oldFiles = originalFiles.get(path);
      const newFiles = desired && stagedHashes.get(desired.skill);
      const files = desired
        ? newFiles
          ? diffFiles(oldFiles, newFiles)
          : []
        : diffFiles(oldFiles);
      return Object.freeze({
        path,
        previous: description(previous?.skill),
        desired: description(desired?.skill),
        requiredBy: Object.freeze([
          ...(desired?.requiredBy ?? previous?.requiredBy ?? []),
        ]),
        observedIntegrity:
          observed?.kind === "present" ? observed.integrity : undefined,
        action,
        reason,
        blocked,
        backup,
        files: Object.freeze(files.map((entry) => Object.freeze(entry))),
      });
    },
  );
  const intendedPaths = new Set(after.map((target) => target.path));
  const preview = Object.freeze({
    preservedTargets: Object.freeze(
      (saved?.ambiguous ?? [])
        .map((target) => target.path)
        .filter((path) => !intendedPaths.has(path)),
    ),
    targets: Object.freeze(changes),
    state: Object.freeze(
      state
        .filter(({ before, after }) => !before?.equals(after))
        .map(({ path, before, after }) =>
          Object.freeze({
            path,
            before: before?.toString("utf8"),
            after: after.toString("utf8"),
          }),
        ),
    ),
    blocked: changes.some(({ blocked }) => blocked),
  });
  signal?.throwIfAborted();
  return {
    preview,
    project,
    operations,
    state,
    payloads,
    recoveryHome,
    recoveryRun,
  };
}
