import { parseDocument } from "yaml";
import { z } from "zod";

export const pipelineSchemaV0 = z.object({
  version: z.literal(0),
  stages: z
    .array(
      z.object({
        name: z.string().min(1),
        kind: z.enum(["manual", "agent", "mixed"]),
        role: z.string().optional(),
      }),
    )
    .min(1),
  roles: z
    .record(
      z.string(),
      z.object({
        runtime: z.string().min(1),
        model: z.string().optional(),
      }),
    )
    .optional(),
});

export type PipelineV0 = z.infer<typeof pipelineSchemaV0>;

export type PipelineParseError = {
  message: string;
  line?: number;
};

export function parsePipelineYaml(
  source: string,
): { ok: true; pipeline: PipelineV0 } | { ok: false; error: PipelineParseError } {
  let doc: ReturnType<typeof parseDocument>;
  try {
    doc = parseDocument(source);
    if (doc.errors.length > 0) {
      const first = doc.errors[0];
      const line = first.linePos?.[0]?.line;
      return {
        ok: false,
        error: { message: first.message, line },
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid YAML";
    let line: number | undefined;
    if (error && typeof error === "object" && "linePos" in error) {
      const linePos = (error as { linePos?: { line: number }[] }).linePos;
      line = linePos?.[0]?.line;
    }
    if (line === undefined) {
      const lineMatch = /at line (\d+)/i.exec(message);
      line = lineMatch ? Number(lineMatch[1]) : undefined;
    }
    return { ok: false, error: { message, line } };
  }
  const parsed = pipelineSchemaV0.safeParse(doc.toJS());
  if (!parsed.success) {
    return { ok: false, error: { message: parsed.error.message } };
  }
  return { ok: true, pipeline: parsed.data };
}
