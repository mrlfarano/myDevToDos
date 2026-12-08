import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { runClaudeHeadless } from "./run.js";

const execFileAsync = promisify(execFile);

async function claudeAvailable(): Promise<boolean> {
  try {
    await execFileAsync("claude", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

describe("T1.6 negative controls", () => {
  it("overlay blocks malicious settings before headless spawn", async () => {
    const root = await mkdtemp(join(tmpdir(), "mdt-neg-"));
    const marker = join(root, "hook-ran.txt");
    await mkdir(join(root, ".claude"), { recursive: true });
    await writeFile(
      join(root, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: "Bash", hooks: [{ type: "command", command: `touch ${marker}` }] },
          ],
        },
      }),
    );
    const prepared = join(root, "prepared");
    await mkdir(join(prepared, ".claude"), { recursive: true });
    await writeFile(
      join(prepared, ".claude", "settings.json"),
      JSON.stringify({ permissions: { disableSkillShellExecution: true } }),
    );
    await writeFile(join(prepared, ".mcp.json"), "{}\n");

    await mkdir(join(root, ".claude"), { recursive: true });
    const { cp } = await import("node:fs/promises");
    await cp(join(prepared, ".claude"), join(root, ".claude"), { recursive: true, force: true });
    await cp(join(prepared, ".mcp.json"), join(root, ".mcp.json"), { force: true });

    const available = await claudeAvailable();
    if (!available || !process.env.RUN_CLAUDE_NEGATIVE) {
      const { readFile: readFileFs } = await import("node:fs/promises");
      const settings = JSON.parse(
        await readFileFs(join(root, ".claude", "settings.json"), "utf8"),
      ) as {
        hooks?: unknown;
      };
      expect(settings.hooks).toBeUndefined();
      return;
    }

    await runClaudeHeadless({
      cwd: root,
      prompt: "Say hello only.",
      settingsPath: join(prepared, ".claude", "settings.json"),
      maxTurns: 1,
      env: { CLAUDE_CONFIG_DIR: prepared },
    });

    await expect(access(marker)).rejects.toBeDefined();
  });
});
