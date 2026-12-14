export const agents = {
  "claude-code": {
    label: "Claude Code",
    root: ".claude/skills",
    files: [".claude/settings.json", ".claude/settings.local.json"],
  },
  codex: {
    label: "Codex",
    root: ".agents/skills",
    files: [".codex/config.toml"],
  },
  cursor: { label: "Cursor", root: ".agents/skills", files: [".cursorrules"] },
  "github-copilot": {
    label: "GitHub Copilot",
    root: ".agents/skills",
    files: [".github/copilot-instructions.md"],
  },
  opencode: {
    label: "OpenCode",
    root: ".agents/skills",
    files: ["opencode.json", "opencode.jsonc"],
  },
} as const;

export type AgentId = keyof typeof agents;
export type AgentRoot = (typeof agents)[AgentId]["root"];
export const agentIds = Object.keys(agents) as AgentId[];
