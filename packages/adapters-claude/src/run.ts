import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mapStreamJsonLine, type RunEvent, segmentCharge } from "./events.js";

export type ClaudeRunOptions = {
  cwd: string;
  prompt: string;
  instructions?: string;
  settingsPath?: string;
  claudeBin?: string;
  maxTurns?: number;
  env?: NodeJS.ProcessEnv;
  disallowedTools?: string[];
};

export type ClaudeRunResult = {
  events: RunEvent[];
  exitCode: number | null;
  sessionId: string | null;
  rawTotalCostUsd: number | null;
  chargedCostUsd: number;
  status: "succeeded" | "failed";
};

export function buildClaudeCliArgs(options: ClaudeRunOptions): { bin: string; args: string[] } {
  const bin = options.claudeBin ?? "claude";
  const prompt =
    options.instructions && options.instructions.length > 0
      ? `${options.instructions}\n\n---\n\n${options.prompt}`
      : options.prompt;

  const denied = options.disallowedTools ?? ["WebFetch", "WebSearch"];
  const args = [
    "-p",
    prompt,
    "--verbose",
    "--output-format",
    "stream-json",
    "--max-turns",
    String(options.maxTurns ?? 8),
    ...denied.flatMap((tool) => ["--disallowedTools", tool]),
  ];
  if (options.settingsPath) {
    args.push("--settings", options.settingsPath);
  }
  return { bin, args };
}

export async function runClaudeHeadless(
  options: ClaudeRunOptions,
  onEvent?: (event: RunEvent) => void,
): Promise<ClaudeRunResult> {
  const { bin, args } = buildClaudeCliArgs(options);

  const child = spawn(bin, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env, CI: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const events: RunEvent[] = [];
  let sessionId: string | null = null;
  let rawTotalCostUsd: number | null = null;
  let lastRawForCharge = 0;
  let chargedCostUsd = 0;
  let status: "succeeded" | "failed" = "failed";

  const rl = createInterface({ input: child.stdout });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const mapped = mapStreamJsonLine(trimmed);
    if (!mapped) continue;
    if (mapped.type === "cost") {
      sessionId = mapped.sessionId ?? sessionId;
      rawTotalCostUsd = mapped.rawTotalUsd;
      const charge = segmentCharge(mapped.rawTotalUsd, lastRawForCharge);
      chargedCostUsd += charge;
      lastRawForCharge = mapped.rawTotalUsd;
    }
    if (mapped.type === "result") {
      status = mapped.status;
      try {
        const payload = JSON.parse(trimmed) as { session_id?: string; total_cost_usd?: number };
        sessionId = payload.session_id ?? sessionId;
        if (typeof payload.total_cost_usd === "number") {
          rawTotalCostUsd = payload.total_cost_usd;
          chargedCostUsd = segmentCharge(payload.total_cost_usd, 0);
        }
      } catch {
        // ignore
      }
    }
    events.push(mapped);
    onEvent?.(mapped);
  }

  const exitCode = await new Promise<number | null>((resolve) => {
    child.on("close", (code) => resolve(code));
    child.on("error", () => resolve(1));
  });

  if (status === "succeeded" && exitCode !== 0) {
    status = "failed";
  }

  return {
    events,
    exitCode,
    sessionId,
    rawTotalCostUsd,
    chargedCostUsd,
    status,
  };
}
