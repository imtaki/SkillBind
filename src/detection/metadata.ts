import { isMap, parseAllDocuments } from "yaml";

export const dependencySections = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
export type DependencySection = (typeof dependencySections)[number];

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function javascriptEntry(value: unknown) {
  if (typeof value !== "string") return false;
  const path = value.startsWith("./") ? value.slice(2) : value;
  return (
    /\.(?:[cm]?js|jsx)$/.test(path) &&
    path.split("/").every((part) => /^[a-z0-9_*-][a-z0-9._*-]*$/i.test(part))
  );
}

export function javascriptEntryField(manifest: Record<string, unknown>) {
  for (const key of ["main", "module"] as const) {
    if (javascriptEntry(manifest[key])) return key;
  }
  if (
    javascriptEntry(manifest.bin) ||
    (isObject(manifest.bin) &&
      Object.values(manifest.bin).some(javascriptEntry))
  ) {
    return "bin";
  }
  const exports = [manifest.exports];
  while (exports.length > 0) {
    const value = exports.pop();
    if (
      typeof value === "string" &&
      value.startsWith("./") &&
      javascriptEntry(value)
    )
      return "exports";
    if (isObject(value) || Array.isArray(value)) {
      for (const entry of Object.values(value)) exports.push(entry);
    }
  }
  return undefined;
}

const providers = {
  '"postgresql"': "prisma-postgresql",
  '"mysql"': "prisma-mysql",
  '"sqlite"': "prisma-sqlite",
  '"mongodb"': "prisma-mongodb",
} as const;

export function prismaProvider(source: string) {
  const tokens: string[] = [];
  const syntax =
    /\/\/[^\r\n]*|\/\*[\s\S]*?(?:(\*\/)|$)|"(?:\\[^\r\n]|[^"\\\r\n])*(?:(")|\\?(?=[\r\n]|$))|[A-Za-z_]\w*|\S/g;
  for (const match of source.matchAll(syntax)) {
    const [token, commentEnd, stringEnd] = match;
    if (token.startsWith("//")) continue;
    if (token.startsWith("/*")) {
      if (!commentEnd) return { warning: "Malformed Prisma schema" };
      continue;
    }
    if (token.startsWith('"') && !stringEnd)
      return { warning: "Malformed Prisma schema" };
    tokens.push(token);
  }

  const found: string[] = [];
  let depth = 0;
  let datasource = false;
  let datasources = 0;
  for (const [index, token] of tokens.entries()) {
    if (token === "{") {
      if (
        depth === 0 &&
        tokens[index - 2] === "datasource" &&
        /^[A-Za-z_]\w*$/.test(tokens[index - 1] ?? "")
      ) {
        datasource = true;
        datasources++;
      }
      depth++;
    }
    if (token === "}") {
      depth--;
      if (depth === 0) datasource = false;
      if (depth < 0) return { warning: "Malformed Prisma schema" };
    }
    if (
      datasource &&
      depth === 1 &&
      token === "provider" &&
      tokens[index + 1] === "="
    ) {
      found.push(tokens[index + 2] ?? "");
    }
  }
  if (depth !== 0) return { warning: "Malformed Prisma schema" };
  if (datasources === 0) return {};
  if (datasources > 1 || found.length > 1)
    return { warning: "Ambiguous Prisma datasource provider" };
  const name = found[0];
  return name && Object.hasOwn(providers, name)
    ? { fact: providers[name as keyof typeof providers] }
    : { warning: "Prisma datasource has no supported literal provider" };
}

export function isShadcnConfig(config: Record<string, unknown>) {
  const aliases = config.aliases;
  return (
    isObject(aliases) &&
    [config.style, aliases.components, aliases.utils].every(
      (value) => typeof value === "string" && value.trim().length > 0,
    )
  );
}

const kubernetesKinds = new Set([
  "ConfigMap",
  "CronJob",
  "DaemonSet",
  "Deployment",
  "HorizontalPodAutoscaler",
  "Ingress",
  "Job",
  "Namespace",
  "NetworkPolicy",
  "PersistentVolume",
  "PersistentVolumeClaim",
  "Pod",
  "Role",
  "RoleBinding",
  "Service",
  "ServiceAccount",
  "StatefulSet",
]);

export function kubernetesManifest(source: string) {
  try {
    const docs = parseAllDocuments(source, { schema: "core" });
    if (docs.some((doc) => doc.errors.length > 0)) return "invalid";
    return docs.some((doc) => {
      const api = doc.get("apiVersion");
      const kind = doc.get("kind");
      const metadata = doc.get("metadata", true);
      return (
        typeof api === "string" &&
        /^(?:(?:apps|batch|networking\.k8s\.io|rbac\.authorization\.k8s\.io|autoscaling|policy)\/)?v[1-9]\d*(?:(?:alpha|beta)[1-9]\d*)?$/.test(
          api,
        ) &&
        typeof kind === "string" &&
        kubernetesKinds.has(kind) &&
        isMap(metadata) &&
        [metadata.get("name"), metadata.get("generateName")].some(
          (value) => typeof value === "string" && value.length > 0,
        )
      );
    })
      ? "match"
      : "unknown";
  } catch {
    return "invalid";
  }
}
