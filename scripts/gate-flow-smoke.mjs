#!/usr/bin/env node
/**
 * PH1 gate flow smoke (T1.15/T1.16) without GitHub network.
 * Run: npm run build && npm run smoke:gate
 */
import {
  canLeaveVerify,
  ingestIssueSnapshot,
  loadPipelineFromString,
  recordCiStatus,
  recordVerdict,
} from "@mydevtodos/core";
import { parsePipelineYaml } from "@mydevtodos/pipeline";
import { openStorage } from "@mydevtodos/storage";

const PIPELINE_YAML = `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
  - name: Verify
    kind: mixed
    role: reviewer
  - name: Review
    kind: manual
roles:
  implementer:
    runtime: claude-code
  reviewer:
    runtime: claude-code
`;

const parsed = parsePipelineYaml(PIPELINE_YAML);
if (!parsed.ok) throw new Error("pipeline fixture invalid");

const storage = openStorage(":memory:");
loadPipelineFromString(storage, PIPELINE_YAML);

function snap(labels) {
  return {
    host: "github",
    hostId: "100",
    title: "Smoke",
    body: "Acceptance criteria",
    labels,
    observedAt: new Date().toISOString(),
  };
}

const id = "github:100";

ingestIssueSnapshot(storage, parsed.pipeline, snap(["agent:delegate", "stage:verify"]));

const blocked = ingestIssueSnapshot(
  storage,
  parsed.pipeline,
  snap(["agent:delegate", "stage:review"]),
);
if (blocked.action !== "gate_blocked") {
  console.error("expected gate_blocked, got", blocked);
  process.exit(1);
}

storage.db
  .prepare(
    `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
     VALUES (?, 1, 'https://example/pr/1', 'deadbeef', 'mdt/smoke', datetime('now'))`,
  )
  .run(id);
// CI success is judged under the required checks in force when it is recorded.
process.env.MDT_REQUIRED_CI_CHECKS = "ci";
recordCiStatus(storage, id, "deadbeef", "success");
// A verdict counts only when it came from a reviewer run that succeeded on that
// head, with the criteria the card authorizes at that moment.
storage.db
  .prepare(
    `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, head_sha, criteria_sha256, created_at, updated_at)
     VALUES ('run-smoke', ?, 'verify', 'smoke:verify:deadbeef', 'reviewer', 'succeeded', 'deadbeef',
             (SELECT delegate_body_sha256 FROM work_items WHERE id = ?), datetime('now'), datetime('now'))`,
  )
  .run(id, id);
recordVerdict(
  storage,
  id,
  "deadbeef",
  "reviewer",
  "pass",
  "reviewer-runner",
  undefined,
  undefined,
  "run-smoke",
);

if (!canLeaveVerify(storage, id).allowed) {
  console.error("gate should allow after evidence");
  process.exit(1);
}

const entered = ingestIssueSnapshot(
  storage,
  parsed.pipeline,
  snap(["agent:delegate", "stage:review"]),
);
if (entered.action !== "review_entered") {
  console.error("expected review_entered", entered);
  process.exit(1);
}

storage.db.prepare(`UPDATE pull_requests SET head_sha = 'cafebabe' WHERE work_item_id = ?`).run(id);
recordCiStatus(storage, id, "deadbeef", "success");
recordVerdict(storage, id, "cafebabe", "reviewer", "pass", id);
const afterPush = canLeaveVerify(storage, id);
if (afterPush.allowed) {
  console.error("new head without ci success should block", afterPush);
  process.exit(1);
}
if (!afterPush.missing.includes("ci_success")) {
  console.error("expected missing ci_success", afterPush);
  process.exit(1);
}

storage.db.close();
console.log("gate-flow-smoke: ok");
