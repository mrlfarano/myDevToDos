import type { PipelineV0 } from "@mydevtodos/pipeline";

export function findStageByKey(pipeline: PipelineV0, stageKey: string) {
  const normalized = stageKey.toLowerCase();
  return pipeline.stages.find((stage) => stage.name.toLowerCase() === normalized);
}

export function roleForStage(pipeline: PipelineV0, stageKey: string): string | null {
  const stage = findStageByKey(pipeline, stageKey);
  return stage?.role ?? null;
}
