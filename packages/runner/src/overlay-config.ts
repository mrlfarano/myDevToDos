import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

/** Replace repository-controlled Claude/MCP paths with the runner-prepared tree (T1.7). */
export async function overlayPreparedConfig(
  workspacePath: string,
  preparedRoot: string,
): Promise<void> {
  const claudeSrc = join(preparedRoot, ".claude");
  const claudeDst = join(workspacePath, ".claude");
  await rm(claudeDst, { recursive: true, force: true }).catch(() => undefined);
  await mkdir(claudeDst, { recursive: true });
  await cp(claudeSrc, claudeDst, { recursive: true, force: true });
  await cp(join(preparedRoot, ".mcp.json"), join(workspacePath, ".mcp.json"), { force: true });
}
