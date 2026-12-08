import { defineAgent } from "eve";

export default defineAgent({
  model: "anthropic/claude-haiku-5.5",
  reasoning: "high",
  // Only the tools in agent/tools/: no bash, file or web tools that a pasted listing could steer.
  defaultTools: false,
  limits: {
    // Pauses the chat with a Continue/Stop prompt after ~$1 of model spend (default is 40M tokens).
    sessionUsage: ({ window }) =>
      (window.costUsd ?? 0) >= 1 || window.inputTokens - window.cacheReadTokens >= 500_000,
    // A fresh session each week keeps the replayed history, and so every call, small.
    sessionTimeoutMs: 7 * 24 * 60 * 60 * 1000,
  },
});
