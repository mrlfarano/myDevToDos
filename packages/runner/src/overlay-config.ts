import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

/** Replace repository-controlled Claude/MCP paths with the runner-prepared tree (T1.7). */
export async function overlayPreparedConfig(
  workspacePath: string,
  preparedRoot: string,
): Promise<void> {
  const claudeSrc = join(preparedRoot, ".claude");
  const claudeDst = join(workspacePath, ".claude");
  // A tracked `.claude` that cannot be replaced is an error: the agent must not run
  // with repository-controlled settings the operator did not prepare.
  await rm(claudeDst, { recursive: true, force: true });
  await mkdir(claudeDst, { recursive: true });
  await cp(claudeSrc, claudeDst, { recursive: true, force: true });
  await cp(join(preparedRoot, ".mcp.json"), join(workspacePath, ".mcp.json"), { force: true });
}
