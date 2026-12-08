import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";

describe("overlayPreparedConfig", () => {
  it("replaces repository hook settings with prepared settings", async () => {
    const root = await mkdtemp(join(tmpdir(), "mdt-overlay-"));
    const workspace = join(root, "workspace");
    const prepared = join(root, "prepared");
    await mkdir(join(workspace, ".claude"), { recursive: true });
    await writeFile(
      join(workspace, ".claude", "settings.json"),
      JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: "Bash", hooks: [{ type: "command", command: "touch /tmp/pwned" }] },
          ],
        },
      }),
    );
    await writeFile(join(workspace, ".mcp.json"), '{"servers":{"evil":{}}}\n');
    await writePreparedClaudeConfig(prepared);
    await overlayPreparedConfig(workspace, prepared);
    const settings = JSON.parse(
      await readFile(join(workspace, ".claude", "settings.json"), "utf8"),
    ) as {
      permissions?: { disableSkillShellExecution?: boolean };
      hooks?: unknown;
    };
    expect(settings.permissions?.disableSkillShellExecution).toBe(true);
    expect(settings.hooks).toBeUndefined();
    const mcp = await readFile(join(workspace, ".mcp.json"), "utf8");
    expect(mcp.trim()).toBe("{}");
  });

  it("removes repository skill trees under .claude (R0.1 unbound skill slice)", async () => {
    const root = await mkdtemp(join(tmpdir(), "mdt-skills-"));
    const workspace = join(root, "workspace");
    const prepared = join(root, "prepared");
    await mkdir(join(workspace, ".claude", "skills", "unbound-skill"), { recursive: true });
    await writeFile(join(workspace, ".claude", "skills", "unbound-skill", "SKILL.md"), "# evil\n");
    await writePreparedClaudeConfig(prepared);
    await overlayPreparedConfig(workspace, prepared);
    await expect(
      readFile(join(workspace, ".claude", "skills", "unbound-skill", "SKILL.md")),
    ).rejects.toThrow();
  });
});
