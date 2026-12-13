import { PassThrough } from "node:stream";
import { setImmediate } from "node:timers/promises";
import { autocompleteMultiselect } from "@clack/prompts";
import { expect, it, vi } from "vitest";

it("keeps selections when keyboard filtering hides them in a narrow terminal", async () => {
  vi.stubEnv("TERM", "xterm-256color");
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    setRawMode: vi.fn(),
  });
  const output = Object.assign(new PassThrough(), {
    isTTY: true,
    columns: 36,
    rows: 10,
  });
  let screen = "";
  output.on("data", (value: Buffer) => {
    screen += value.toString();
  });

  const choice = autocompleteMultiselect({
    input,
    output,
    message: "Choose technologies",
    maxItems: 3,
    options: ["React", "Vite", "Vitest", "Vue"].map((label) => ({
      value: label,
      label,
    })),
    signal: AbortSignal.timeout(1000),
  });
  for (const keys of [
    "react",
    "\x1b[B",
    " ",
    "\x15",
    "vue",
    "\x1b[B",
    " ",
    "\r",
  ]) {
    input.write(keys);
    await setImmediate();
  }
  try {
    await expect(choice, screen).resolves.toEqual(["React", "Vue"]);
    expect(screen).toContain("2 items selected");
    expect(input.setRawMode).toHaveBeenLastCalledWith(false);
  } finally {
    vi.unstubAllEnvs();
    input.destroy();
    output.destroy();
  }
});
