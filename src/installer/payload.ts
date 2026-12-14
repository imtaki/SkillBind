import { createHash } from "node:crypto";

export const maxPayloadFiles = 1000;
export const maxPayloadBytes = 20 * 1024 * 1024;
const maxPayloadEntries = 4 * maxPayloadFiles;

const unsafeCharacter = /[<>:"\\|?*\p{Cc}\p{Cf}\p{Cs}\uFFFD]/u;
const deviceName =
  /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i;

export function pathKey(path: string) {
  return path.normalize("NFC").toLowerCase().toUpperCase().normalize("NFC");
}

export function pathParts(path: string) {
  const parts = path.split("/");
  if (
    parts.length > 64 ||
    parts.some(
      (part) =>
        !part ||
        part.toLowerCase() === ".env" ||
        part.endsWith(".") ||
        part.endsWith(" ") ||
        unsafeCharacter.test(part) ||
        deviceName.test(part) ||
        Buffer.byteLength(part) > 255,
    )
  ) {
    throw new Error("Unsafe payload or project path");
  }
  return parts;
}

export function registerPath(
  seen: Map<string, { path: string; directory: boolean }>,
  path: string,
  directory: boolean,
) {
  let current = "";
  const parts = pathParts(path);
  for (const [index, part] of parts.entries()) {
    current += current ? `/${part}` : part;
    const key = pathKey(current);
    const isDirectory = directory || index < parts.length - 1;
    const existing = seen.get(key);
    if (
      existing &&
      (existing.path !== current || !existing.directory || !isDirectory)
    )
      throw new Error("Duplicate or colliding payload path");
    seen.set(key, { path: current, directory: isDirectory });
    if (seen.size > maxPayloadEntries)
      throw new Error("Payload has too many filesystem entries");
  }
}

type Files = ReadonlyMap<string, Buffer>;
export type Payload = { files: Files; modes: ReadonlyMap<string, number> };

const byBytes = (a: string, b: string) =>
  Buffer.compare(Buffer.from(a), Buffer.from(b));

export function hashFiles(files: Files) {
  if (files.size > maxPayloadFiles)
    throw new Error("Payload exceeds 1,000 files");
  const seen = new Map<string, { path: string; directory: boolean }>();
  const entries = [...files].map(([path, bytes]) => {
    registerPath(seen, path, false);
    return { path: Buffer.from(path.normalize("NFC")), bytes };
  });
  const hash = createHash("sha256");
  const lengths = Buffer.alloc(8);
  let total = 0;
  for (const { path, bytes } of entries.sort((a, b) =>
    Buffer.compare(a.path, b.path),
  )) {
    total += bytes.length;
    if (total > maxPayloadBytes) throw new Error("Payload exceeds 20 MiB");
    lengths.writeUInt32BE(path.length);
    hash.update(lengths.subarray(0, 4));
    hash.update(path);
    lengths.writeBigUInt64BE(BigInt(bytes.length));
    hash.update(lengths);
    hash.update(bytes);
  }
  return `sha256-${hash.digest("hex")}`;
}

export function fileHashes(files: Files) {
  return new Map(
    [...files].map(([path, bytes]) => [
      path.normalize("NFC"),
      createHash("sha256").update(bytes).digest("hex"),
    ]),
  );
}

export function diffFiles(
  old: ReadonlyMap<string, string> = new Map(),
  next: ReadonlyMap<string, string> = new Map(),
) {
  const paths = [...new Set([...old.keys(), ...next.keys()])].sort(byBytes);
  return paths.flatMap((path) => {
    const a = old.get(path);
    const b = next.get(path);
    if (a === b) return [];
    return [{ path, change: a && b ? "modified" : b ? "added" : "removed" }];
  });
}
