import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { configSchema, lockSchema } from "../src/config/schemas.ts";
import { loadCatalog } from "../src/registry/catalog.ts";
import { skillSchema, technologySchema } from "../src/registry/schemas.ts";

const action = process.argv[2];
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const schemas = [
  ["technology", technologySchema],
  ["skill", skillSchema],
  ["skillbind", configSchema],
  ["skillbind-lock", lockSchema],
] as const;

try {
  const { technologies, skills } = loadCatalog("registry");
  if (technologies.length === 0)
    throw new Error("The technology catalog is empty");

  if (action === "bundle") {
    writeFileSync("dist/catalog.json", json({ technologies, skills }));
    mkdirSync("dist/schemas", { recursive: true });
    for (const [name] of schemas)
      copyFileSync(
        `registry/schemas/${name}.schema.json`,
        `dist/schemas/${name}.schema.json`,
      );
  } else if (action === "schemas" || action === "check") {
    if (action === "schemas")
      mkdirSync("registry/schemas", { recursive: true });
    for (const [name, schema] of schemas) {
      const path = `registry/schemas/${name}.schema.json`;
      const rendered = json(z.toJSONSchema(schema, { io: "input" }));
      if (action === "schemas") writeFileSync(path, rendered);
      else if (readFileSync(path, "utf8") !== rendered)
        throw new Error(`${path} is stale. Run pnpm registry:generate.`);
    }
    console.log(
      `Validated ${technologies.length} technologies and ${skills.length} reviewed skills.`,
    );
  } else {
    throw new Error("Expected check, schemas, or bundle");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
