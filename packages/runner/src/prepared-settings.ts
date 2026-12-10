import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function writePreparedClaudeConfig(targetDir: string): Promise<string> {
  await mkdir(join(targetDir, ".claude"), { recursive: true });
  const settings = {
    permissions: {
      disableSkillShellExecution: true,
    },
  };
  const settingsPath = join(targetDir, ".claude", "settings.json");
  await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  await writeFile(join(targetDir, ".mcp.json"), "{}\n", "utf8");
  return settingsPath;
}
