import { readFileSync } from "node:fs";
import { type PipelineV0, parsePipelineYaml } from "@mydevtodos/pipeline";
import type { Storage } from "@mydevtodos/storage";

export function loadPipelineFromFile(storage: Storage, filePath: string): PipelineV0 | null {
  const source = readFileSync(filePath, "utf8");
  return loadPipelineFromString(storage, source);
}

export function loadPipelineFromString(storage: Storage, source: string): PipelineV0 | null {
  const parsed = parsePipelineYaml(source);
  const loadedAt = new Date().toISOString();
  if (!parsed.ok) {
    storage.db
      .prepare(
        `INSERT INTO pipeline_state (id, yaml, loaded_at, error)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET yaml = excluded.yaml, loaded_at = excluded.loaded_at, error = excluded.error`,
      )
      .run(source, loadedAt, parsed.error.message);
    return null;
  }
  storage.db
    .prepare(
      `INSERT INTO pipeline_state (id, yaml, loaded_at, error)
       VALUES (1, ?, ?, NULL)
       ON CONFLICT(id) DO UPDATE SET yaml = excluded.yaml, loaded_at = excluded.loaded_at, error = NULL`,
    )
    .run(source, loadedAt);
  return parsed.pipeline;
}

export function getActivePipeline(storage: Storage): PipelineV0 | null {
  const row = storage.db.prepare(`SELECT yaml, error FROM pipeline_state WHERE id = 1`).get() as
    | { yaml: string; error: string | null }
    | undefined;
  if (!row || row.error) return null;
  const parsed = parsePipelineYaml(row.yaml);
  return parsed.ok ? parsed.pipeline : null;
}
