import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mapStreamJsonLine, type RunEvent, segmentCharge } from "./events.js";

/** Ceiling per headless process when neither the caller nor the environment sets one. */
export const DEFAULT_MAX_BUDGET_USD = 2;

export type ClaudeRunOptions = {
  cwd: string;
  prompt: string;
  instructions?: string;
  settingsPath?: string;
  claudeBin?: string;
  maxTurns?: number;
  /** Spending cap for one process, in US dollars; passed as `--max-budget-usd`. */
  maxBudgetUsd?: number;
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
  /** Why the process could not run at all (no such executable); null otherwise. */
  error?: string | null;
};

function positiveNumber(value: string | undefined): number | null {
  const parsed = Number(value);
  return value && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Option first, then `MDT_MAX_BUDGET_USD`, then the default cap. Never uncapped. */
export function resolveMaxBudgetUsd(option?: number): number {
  if (option !== undefined && Number.isFinite(option) && option > 0) return option;
  return positiveNumber(process.env.MDT_MAX_BUDGET_USD) ?? DEFAULT_MAX_BUDGET_USD;
}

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
    "--max-budget-usd",
    String(resolveMaxBudgetUsd(options.maxBudgetUsd)),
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
    // An explicit environment is used as given: the caller has already chosen what the
    // agent process may see. Spreading the parent environment back in would undo that.
    env: options.env ? { ...options.env } : { ...process.env, CI: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const events: RunEvent[] = [];
  let sessionId: string | null = null;
  let rawTotalCostUsd: number | null = null;
  let lastRawForCharge = 0;
  let chargedCostUsd = 0;
  let status: "succeeded" | "failed" = "failed";

  const rl = createInterface({ input: child.stdout });
  // A process that cannot start (no such executable, no permission) reports through
  // `error`, never through its output. The listener is attached before anything is
  // read: an unhandled `error` event takes the whole runner down with it.
  const failure: { error: Error | null } = { error: null };
  const ended = new Promise<number | null>((resolve) => {
    child.on("error", (error) => {
      failure.error = error;
      rl.close();
      resolve(null);
    });
    child.on("close", (code) => resolve(code));
  });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    for (const event of mapStreamJsonLine(trimmed)) {
      if (event.type === "cost") {
        sessionId = event.sessionId ?? sessionId;
        rawTotalCostUsd = event.rawTotalUsd;
        chargedCostUsd += segmentCharge(event.rawTotalUsd, lastRawForCharge);
        lastRawForCharge = event.rawTotalUsd;
      }
      if (event.type === "result") {
        status = event.status;
      }
      events.push(event);
      onEvent?.(event);
    }
  }

  const exitCode = await ended;

  if (failure.error) {
    return {
      events,
      exitCode: null,
      sessionId,
      rawTotalCostUsd,
      chargedCostUsd,
      status: "failed",
      error: `the agent process did not start: ${failure.error.message}`,
    };
  }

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
