import { type PipelineV0, parsePipelineYaml } from "@mydevtodos/pipeline";
import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { countEvents, type IssueSnapshot, ingestIssueSnapshot } from "./store.js";

const PIPELINE_YAML = `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`;

function loadPipeline(): PipelineV0 {
  const parsed = parsePipelineYaml(PIPELINE_YAML);
  if (!parsed.ok) throw new Error("fixture pipeline invalid");
  return parsed.pipeline;
}

const PIPELINE = loadPipeline();

function snapshot(
  overrides: Partial<IssueSnapshot> & Pick<IssueSnapshot, "labels">,
): IssueSnapshot {
  return {
    host: "github",
    hostId: "42",
    title: "Fix login",
    body: "Acceptance criteria here",
    observedAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

describe("stage entry dispatch", () => {
  it("creates one queued run when an authorized item enters an agent stage", () => {
    const storage = openStorage(":memory:");
    const base = snapshot({ labels: ["agent:delegate"] });
    ingestIssueSnapshot(storage, PIPELINE, base);
    const entered = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:build"],
      observedAt: "2026-12-08T12:01:00.000Z",
    });
    expect(entered.action).toBe("run_created");

    const replay = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:build"],
      observedAt: "2026-12-08T12:01:00.000Z",
    });
    expect(replay.action).toBe("none");

    const runs = storage.db
      .prepare(`SELECT COUNT(*) AS c FROM runs WHERE status = 'queued'`)
      .get() as {
      c: number;
    };
    expect(runs.c).toBe(1);
    storage.db.close();
  });

  it("blocks when authorization label is missing", () => {
    const storage = openStorage(":memory:");
    const result = ingestIssueSnapshot(
      storage,
      PIPELINE,
      snapshot({ labels: ["stage:build"], observedAt: "2026-12-08T12:02:00.000Z" }),
    );
    expect(result.action).toBe("blocked");
    if (result.action === "blocked") {
      expect(result.reason).toBe("missing_authorization_label");
    }
    storage.db.close();
  });

  it("blocks when the body changes after delegate without re-authorization", () => {
    const storage = openStorage(":memory:");
    ingestIssueSnapshot(storage, PIPELINE, snapshot({ labels: ["agent:delegate"] }));
    ingestIssueSnapshot(storage, PIPELINE, {
      ...snapshot({ labels: ["agent:delegate"] }),
      body: "edited after delegate",
      observedAt: "2026-12-08T12:03:00.000Z",
    });
    const result = ingestIssueSnapshot(storage, PIPELINE, {
      ...snapshot({ labels: ["agent:delegate", "stage:build"] }),
      body: "edited after delegate",
      observedAt: "2026-12-08T12:04:00.000Z",
    });
    expect(result.action).toBe("blocked");
    storage.db.close();
  });

  it("appends events on each sync for replay count", () => {
    const storage = openStorage(":memory:");
    const itemId = "github:7";
    for (let index = 0; index < 5; index++) {
      ingestIssueSnapshot(
        storage,
        PIPELINE,
        snapshot({
          hostId: "7",
          labels: ["agent:delegate"],
          observedAt: `2026-12-08T12:0${index}:00.000Z`,
          body: `body-${index}`,
        }),
      );
    }
    expect(countEvents(storage, itemId)).toBeGreaterThanOrEqual(5);
    storage.db.close();
  });
});
