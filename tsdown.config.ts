import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { defineConfig } from "tsdown";

const local = createRequire(import.meta.url);
const prompts = createRequire(local.resolve("@clack/prompts"));
const width = createRequire(prompts.resolve("fast-string-width"));
const bundled = [
  ["commander", local, "LICENSE"],
  ["yaml", local, "../LICENSE"],
  ["zod", local, "LICENSE"],
  ["@clack/prompts", local, "../LICENSE"],
  ["@clack/core", prompts, "../LICENSE"],
  ["fast-wrap-ansi", prompts, "../LICENSE"],
  ["fast-string-width", prompts, "../license"],
  ["fast-string-truncated-width", width, "../license"],
  ["sisteransi", prompts, "../license"],
] as const;

export default defineConfig({
  entry: ["src/cli.ts"],
  format: "esm",
  platform: "node",
  target: "node22.20",
  fixedExtension: true,
  dts: false,
  deps: { onlyBundle: bundled.map(([name]) => name), onlyImport: [] },
  copy: bundled.map(([name, source, license]) => ({
    from: resolve(dirname(source.resolve(name)), license),
    rename: `${name.replace(/^@/, "").replace("/", "-")}.LICENSE`,
  })),
});
