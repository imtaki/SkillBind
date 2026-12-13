import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/cli.ts"],
  format: "esm",
  platform: "node",
  target: "node22.20",
  fixedExtension: true,
  dts: false,
  deps: { onlyBundle: ["commander"] },
  copy: { from: "node_modules/commander/LICENSE", rename: "commander.LICENSE" },
});
