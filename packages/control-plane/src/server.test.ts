import { loadPipelineFromString } from "@mydevtodos/core";
import { openStorage } from "@mydevtodos/storage";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("control-plane", () => {
  let app: ReturnType<typeof buildApp>;

  afterEach(async () => {
    if (app) await app.close();
  });

  it("returns ok when the database and pipeline are reachable", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`,
    );
    app = buildApp({
      storage,
      staticRoot: "/tmp/mydevtodos-missing-web",
    });
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("control-plane");
  });

  it("dispatches a run when a test issue enters Build with authorization", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "99",
        title: "Test",
        body: "Criteria",
        labels: ["agent:delegate"],
      },
    });
    const dispatch = await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "99",
        title: "Test",
        body: "Criteria",
        labels: ["agent:delegate", "stage:build"],
      },
    });
    expect(dispatch.statusCode).toBe(200);
    const body = dispatch.json() as { result: { action: string } };
    expect(body.result.action).toBe("run_created");
    const runs = await app.inject({ method: "GET", url: "/api/v1/runs" });
    const runList = runs.json() as { runs: { status: string }[] };
    expect(runList.runs.some((run) => run.status === "queued")).toBe(true);
  });

  it("returns gate_blocked when review is requested without evidence", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Verify
    kind: mixed
  - name: Review
    kind: manual
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "7",
        title: "Gate test",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    const blocked = await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "7",
        title: "Gate test",
        body: "Criteria",
        labels: ["agent:delegate", "stage:review"],
      },
    });
    const body = blocked.json() as { result: { action: string; missing?: string[] } };
    expect(body.result.action).toBe("gate_blocked");
    expect(body.result.missing).toEqual(
      expect.arrayContaining(["head_commit", "independent_verdict", "ci_success"]),
    );
  });

  it("allows review after CI and reviewer verdict via API (T1.15 acc #2)", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Verify
    kind: mixed
    role: reviewer
  - name: Review
    kind: manual
roles:
  reviewer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const workItemId = "github:88";
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "rev", token: "rev-secret", runnerRole: "reviewer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "88",
        title: "Full gate",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 8, 'https://example/pr/8', 'head88', 'mdt/88', datetime('now'))`,
      )
      .run(workItemId);
    await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      payload: {
        workItemId,
        headSha: "head88",
        checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
      },
    });
    const verdict = await app.inject({
      method: "POST",
      url: "/api/v1/verdicts",
      headers: { authorization: "Bearer rev-secret" },
      payload: { workItemId, commitSha: "head88", verdict: "pass" },
    });
    expect(verdict.statusCode).toBe(200);
    const entered = await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "88",
        title: "Full gate",
        body: "Criteria",
        labels: ["agent:delegate", "stage:review"],
      },
    });
    expect((entered.json() as { result: { action: string } }).result.action).toBe("review_entered");
    const items = await app.inject({ method: "GET", url: "/api/v1/work-items" });
    const row = (items.json() as { items: { gate?: { allowed: boolean } }[] }).items.find(
      (item) => item.gate?.allowed,
    );
    expect(row?.gate?.allowed).toBe(true);
  });

  it("returns 503 for installation token when the GitHub App is not configured", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const register = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "r", token: "secret-runner" },
    });
    expect(register.statusCode).toBe(200);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/github/installation-token",
      headers: { authorization: "Bearer secret-runner" },
    });
    expect(response.statusCode).toBe(503);
  });

  it("stores stream-json events and segment cost on run complete (T1.6)", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl", token: "impl-tok", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "61",
        title: "Events",
        body: "x",
        labels: ["agent:delegate", "stage:build"],
      },
    });
    const runId = (await app.inject({ method: "GET", url: "/api/v1/runs" })).json() as {
      runs: { id: string }[];
    };
    const id = runId.runs[0]?.id;
    await app.inject({
      method: "POST",
      url: `/api/v1/runs/${id}/complete`,
      headers: { authorization: "Bearer impl-tok" },
      payload: {
        status: "succeeded",
        sessionId: "sess-1",
        totalCostUsd: 0.15,
        events: [
          { eventType: "cost", payload: { rawTotalUsd: 0.1, sessionId: "sess-1" } },
          { eventType: "cost", payload: { rawTotalUsd: 0.15, sessionId: "sess-1" } },
        ],
      },
    });
    const events = await app.inject({ method: "GET", url: `/api/v1/runs/${id}/events` });
    const body = events.json() as { events: { eventType: string }[] };
    expect(body.events.some((event) => event.eventType === "cost")).toBe(true);
    const segments = storage.db
      .prepare(`SELECT charged_cost_usd FROM run_segments WHERE run_id = ? ORDER BY segment_index`)
      .all(id) as { charged_cost_usd: number }[];
    expect(segments).toHaveLength(2);
    expect(segments[1]?.charged_cost_usd).toBeCloseTo(0.05);
  });

  it("persists redacted tokens in run events only as redacted (T1.8 acc #3)", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl", token: "impl-tok2", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "62",
        title: "Redact",
        body: "x",
        labels: ["agent:delegate", "stage:build"],
      },
    });
    const runId = (await app.inject({ method: "GET", url: "/api/v1/runs" })).json() as {
      runs: { id: string }[];
    };
    const id = runId.runs[0]?.id;
    await app.inject({
      method: "POST",
      url: `/api/v1/runs/${id}/complete`,
      headers: { authorization: "Bearer impl-tok2" },
      payload: {
        status: "failed",
        events: [
          {
            eventType: "message",
            payload: { type: "message", text: "x-access-token:[redacted]@github.com ghs_DEADBEEF" },
          },
        ],
      },
    });
    const stored = await app.inject({ method: "GET", url: `/api/v1/runs/${id}/events` });
    const raw = stored.body;
    expect(raw).toContain("[redacted]");
    expect(raw).not.toContain("ghs_DEADBEEF");
  });

  it("shows draft PR on verify card after run complete (T1.8 acc #1)", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
  - name: Verify
    kind: mixed
    role: reviewer
roles:
  implementer:
    runtime: claude-code
  reviewer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl", token: "impl-secret", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "50",
        title: "PR link test",
        body: "Criteria",
        labels: ["agent:delegate", "stage:build"],
      },
    });
    const runList = await app.inject({ method: "GET", url: "/api/v1/runs" });
    const runId = (runList.json() as { runs: { id: string }[] }).runs[0]?.id;
    expect(runId).toBeDefined();
    const complete = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: { authorization: "Bearer impl-secret" },
      payload: {
        status: "succeeded",
        pullRequest: {
          url: "https://github.com/org/repo/pull/50",
          number: 50,
          headSha: "sha50",
          branch: "mdt/50",
        },
      },
    });
    expect(complete.statusCode).toBe(200);
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      payload: {
        host: "github",
        hostId: "50",
        title: "PR link test",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    const items = await app.inject({ method: "GET", url: "/api/v1/work-items" });
    const body = items.json() as {
      items: { pullRequest?: { url: string }; stageKey: string | null }[];
    };
    const row = body.items.find((item) => item.pullRequest?.url);
    expect(row?.stageKey).toBe("verify");
    expect(row?.pullRequest?.url).toContain("/pull/50");
  });

  it("returns ci check snapshots on work-items after gates/ci ingest (T1.8)", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Verify
    kind: mixed
  - name: Review
    kind: manual
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const workItemId = "github:42";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '42', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(workItemId);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 3, 'https://example/pr/3', 'sha42', 'mdt/x', datetime('now'))`,
      )
      .run(workItemId);

    await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      payload: {
        workItemId,
        headSha: "sha42",
        checks: [
          { name: "verify", conclusion: "success", app: { slug: "github-actions" } },
          { name: "lint", conclusion: "failure", app: { slug: "github-actions" } },
        ],
      },
    });

    const items = await app.inject({ method: "GET", url: "/api/v1/work-items" });
    const body = items.json() as {
      items: { ciChecks?: { name: string; conclusion: string | null }[] }[];
    };
    const row = body.items.find((item) => item.ciChecks?.length);
    expect(row?.ciChecks).toHaveLength(2);
    expect(row?.ciChecks?.[0]?.name).toBe("verify");
  });

  it("seeds pull request via smoke API with setup token (PH1 remote gate smoke)", async () => {
    process.env.MDT_RUNNER_SETUP_TOKEN = "smoke-setup";
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/smoke/pull-request",
      headers: { authorization: "Bearer smoke-setup" },
      payload: {
        workItemId: "github:99",
        number: 1,
        url: "https://example/pr/1",
        headSha: "abc",
        branch: "mdt/x",
      },
    });
    expect(response.statusCode).toBe(200);
    const row = storage.db
      .prepare(`SELECT head_sha FROM pull_requests WHERE work_item_id = 'github:99'`)
      .get() as { head_sha: string };
    expect(row.head_sha).toBe("abc");
    delete process.env.MDT_RUNNER_SETUP_TOKEN;
  });

  it("returns manifest conversion instructions on github app callback", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const response = await app.inject({
      method: "GET",
      url: "/github/app/callback?code=test-manifest-code",
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("./scripts/convert-github-app-manifest.sh test-manifest-code");
  });
});
