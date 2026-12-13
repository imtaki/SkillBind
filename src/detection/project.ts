import { type AgentId, agentIds, agents } from "../agents/catalog.ts";
import type { Technology } from "../registry/schemas.ts";
import {
  type DependencySection,
  dependencySections,
  isObject,
  isShadcnConfig,
  javascriptEntryField,
  kubernetesManifest,
  prismaProvider,
} from "./metadata.ts";
import { type DetectionWarning, projectReader } from "./reader.ts";

type DetectionRule = NonNullable<Technology["detection"]>;
type Fact = NonNullable<DetectionRule["facts"]>[number];
type Evidence =
  | {
      kind: "package";
      path: "package.json";
      name: string;
      section: DependencySection;
    }
  | { kind: "file"; path: string }
  | { kind: "fact"; path: string; fact: Fact; field?: string };

type TechnologyMatch = { id: string; evidence: Evidence[] };

const drivers = {
  mongodb: ["mongodb"],
  mysql: ["mysql", "mysql2"],
  postgresql: ["@neondatabase/serverless", "pg", "postgres"],
  sqlite: ["@libsql/client", "better-sqlite3", "sqlite3"],
} as const;

const kubernetesFiles = [
  "deployment.yaml",
  "deployment.yml",
  "k8s.yaml",
  "k8s.yml",
  "k8s/deployment.yaml",
  "k8s/deployment.yml",
  "kubernetes.yaml",
  "kubernetes.yml",
  "kubernetes/deployment.yaml",
  "kubernetes/deployment.yml",
];

export async function detectProject(
  cwd: string,
  technologies: readonly Technology[],
) {
  const warnings: DetectionWarning[] = [];
  const reader = await projectReader(cwd, warnings);
  const packages = new Map<string, Extract<Evidence, { kind: "package" }>[]>();
  const facts: Extract<Evidence, { kind: "fact" }>[] = [];

  async function readObject(path: string) {
    const text = await reader.readText(path);
    if (text === undefined) return undefined;
    try {
      const value: unknown = JSON.parse(text);
      if (isObject(value)) return value;
    } catch {
      // Input text and parser diagnostics can contain project secrets.
    }
    warnings.push({ path, message: "Expected a JSON object" });
    return undefined;
  }

  const manifest = await readObject("package.json");
  if (manifest) {
    for (const section of dependencySections) {
      const dependencies = manifest[section];
      if (dependencies === undefined) continue;
      if (!isObject(dependencies)) {
        warnings.push({
          path: "package.json",
          message: `Expected ${section} to be an object`,
        });
        continue;
      }
      let malformed = false;
      for (const name of Object.keys(dependencies).sort()) {
        if (typeof dependencies[name] !== "string") {
          malformed = true;
          continue;
        }
        const matches = packages.get(name) ?? [];
        matches.push({ kind: "package", path: "package.json", name, section });
        packages.set(name, matches);
      }
      if (malformed)
        warnings.push({
          path: "package.json",
          message: `Ignored non-string entries in ${section}`,
        });
    }
    const field = javascriptEntryField(manifest);
    if (field)
      facts.push({
        kind: "fact",
        path: "package.json",
        fact: "javascript-entry",
        field,
      });
    for (const [name, evidence] of packages) {
      if (!/^@testing-library\/[a-z0-9][a-z0-9._-]*$/.test(name)) continue;
      for (const { section } of evidence) {
        facts.push({
          kind: "fact",
          path: "package.json",
          fact: "testing-library-package",
          field: `${section}.${name}`,
        });
      }
    }
  }

  const prismaPath = "prisma/schema.prisma";
  const prisma = await reader.readText(prismaPath);
  const provider = prisma !== undefined ? prismaProvider(prisma) : {};
  if (provider.fact)
    facts.push({ kind: "fact", path: prismaPath, fact: provider.fact });
  if (provider.warning)
    warnings.push({ path: prismaPath, message: provider.warning });

  const shadcnPath = "components.json";
  const components = await readObject(shadcnPath);
  if (components) {
    if (isShadcnConfig(components))
      facts.push({ kind: "fact", path: shadcnPath, fact: "shadcn-components" });
    else if (components.$schema === "https://ui.shadcn.com/schema.json") {
      warnings.push({
        path: shadcnPath,
        message: "Expected shadcn/ui style and component aliases",
      });
    }
  }

  for (const path of kubernetesFiles) {
    const content = await reader.readText(path);
    if (content === undefined) continue;
    const result = kubernetesManifest(content);
    if (result === "match")
      facts.push({ kind: "fact", path, fact: "kubernetes-manifest" });
    if (result === "invalid")
      warnings.push({
        path,
        message: "Unable to parse Kubernetes evidence as YAML",
      });
  }
  for (const path of await reader.listFiles(".github/workflows", /\.ya?ml$/)) {
    facts.push({ kind: "fact", path, fact: "github-actions-workflow" });
  }

  const fileSignals = new Set(
    technologies.flatMap(({ detection }) => detection?.files ?? []),
  );
  const files = new Set<string>();
  for (const file of [...fileSignals].sort()) {
    if (await reader.hasFile(file)) files.add(file);
  }

  const detected: TechnologyMatch[] = [];
  const unknownTechnologies: string[] = [];
  const technologyIds = new Set(technologies.map(({ id }) => id));
  for (const { id, detection } of technologies.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    const evidence = [
      ...(detection?.packages ?? [])
        .toSorted()
        .flatMap((name) => packages.get(name) ?? []),
      ...(detection?.files ?? [])
        .toSorted()
        .filter((path) => files.has(path))
        .map((path) => ({ kind: "file" as const, path })),
      ...facts.filter(({ fact }) => detection?.facts?.includes(fact)),
    ];
    if (evidence.length > 0) detected.push({ id, evidence });
    else unknownTechnologies.push(id);
  }

  const suggestions: TechnologyMatch[] = [];
  if (!provider.fact) {
    for (const [id, names] of Object.entries(drivers)) {
      const evidence = names.flatMap((name) => packages.get(name) ?? []);
      if (technologyIds.has(id) && evidence.length > 0)
        suggestions.push({ id, evidence });
    }
    if (suggestions.length > 1)
      warnings.push({
        path: "package.json",
        message: "Several database drivers are present",
      });
  }

  const detectedAgents: { id: AgentId; paths: string[] }[] = [];
  const unknownAgents: AgentId[] = [];
  for (const id of agentIds) {
    const paths: string[] = [];
    for (const path of agents[id].files)
      if (await reader.hasFile(path)) paths.push(path);
    if (id === "cursor")
      paths.push(...(await reader.listFiles(".cursor/rules", /\.mdc$/)));
    if (paths.length > 0) detectedAgents.push({ id, paths: paths.sort() });
    else unknownAgents.push(id);
  }

  return {
    technologies: detected,
    agents: detectedAgents,
    suggestions,
    unknown: { technologies: unknownTechnologies, agents: unknownAgents },
    warnings: [
      ...new Map(
        warnings.map((warning) => [
          `${warning.path}\0${warning.message}`,
          warning,
        ]),
      ).values(),
    ],
  };
}
