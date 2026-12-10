import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPipelineFromString, recordVerdict } from "@mydevtodos/core";
import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

const SETUP_TOKEN = "test-setup-token";
const REVIEWER_SETUP_TOKEN = "test-reviewer-setup-token";
const OPERATOR = { authorization: `Bearer ${SETUP_TOKEN}` };
const REVIEWER_OPERATOR = { authorization: `Bearer ${REVIEWER_SETUP_TOKEN}` };

describe("control-plane", () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    // Operator routes fail closed without a setup token; the tests configure both.
    process.env.MDT_RUNNER_SETUP_TOKEN = SETUP_TOKEN;
    process.env.MDT_REVIEWER_SETUP_TOKEN = REVIEWER_SETUP_TOKEN;
    // The names CI must show are configuration; the synthetic CI of these tests has one.
    process.env.MDT_REQUIRED_CI_CHECKS = "verify";
    delete process.env.MDT_DEV_OPEN_REGISTRATION;
  });

  afterEach(async () => {
    if (app) await app.close();
    delete process.env.MDT_RUNNER_SETUP_TOKEN;
    delete process.env.MDT_DEV_OPEN_REGISTRATION;
    delete process.env.MDT_REVIEWER_SETUP_TOKEN;
    delete process.env.MDT_IMPLEMENTER_SETUP_TOKEN;
    delete process.env.MDT_REQUIRED_CI_CHECKS;
  });

  /** A run result is only accepted from the runner that claimed the run. */
  const claimFirstRun = async (token: string) => {
    const claimed = await app.inject({
      method: "POST",
      url: "/api/v1/runners/heartbeat",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    return (claimed.json() as { assignment: { runId: string; workItemId?: string } | null })
      .assignment;
  };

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
      headers: OPERATOR,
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
      headers: OPERATOR,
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
      headers: OPERATOR,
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
      headers: OPERATOR,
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
      headers: REVIEWER_OPERATOR,
      payload: { name: "rev", token: "rev-secret", runnerRole: "reviewer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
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
         VALUES (?, 8, 'https://example/pr/8', 'head88abc', 'mdt/88', datetime('now'))`,
      )
      .run(workItemId);
    await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      headers: OPERATOR,
      payload: {
        workItemId,
        headSha: "head88abc",
        checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        suitesCompleted: true,
      },
    });
    // A standalone verdict is accepted only from a reviewer whose own run on the item
    // finished successfully; posting the issue into Verify queued that run.
    const refusedWithoutRun = await app.inject({
      method: "POST",
      url: "/api/v1/verdicts",
      headers: { authorization: "Bearer rev-secret" },
      payload: { workItemId, commitSha: "head88abc", verdict: "pass" },
    });
    expect(refusedWithoutRun.statusCode).toBe(403);
    expect((refusedWithoutRun.json() as { error: string }).error).toBe("no_reviewer_run");
    const held = await claimFirstRun("rev-secret");
    expect(held?.workItemId).toBe(workItemId);
    // While the reviewer is still working, its verdict does not exist yet.
    const refusedWhileRunning = await app.inject({
      method: "POST",
      url: "/api/v1/verdicts",
      headers: { authorization: "Bearer rev-secret" },
      payload: { workItemId, commitSha: "head88abc", verdict: "pass" },
    });
    expect(refusedWhileRunning.statusCode).toBe(403);
    expect((refusedWhileRunning.json() as { error: string }).error).toBe(
      "reviewer_run_not_finished",
    );
    const finished = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${held?.runId}/complete`,
      headers: { authorization: "Bearer rev-secret" },
      payload: { status: "succeeded", headSha: "head88abc" },
    });
    expect(finished.statusCode).toBe(200);
    const verdict = await app.inject({
      method: "POST",
      url: "/api/v1/verdicts",
      headers: { authorization: "Bearer rev-secret" },
      payload: { workItemId, commitSha: "head88abc", verdict: "pass" },
    });
    expect(verdict.statusCode).toBe(200);
    const entered = await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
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

  it("hands out an installation token only to a runner that is executing a run", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const register = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload: { name: "r", token: "secret-runner" },
    });
    expect(register.statusCode).toBe(200);
    const mint = (headers: Record<string, string>) =>
      app.inject({ method: "POST", url: "/api/v1/github/installation-token", headers });
    expect((await mint({})).statusCode).toBe(401);
    // Registered but idle: no token, whatever the App configuration.
    const idle = await mint({ authorization: "Bearer secret-runner" });
    expect(idle.statusCode).toBe(403);
    expect((idle.json() as { error: string }).error).toBe("no_active_run");
    // The operator check says whether the App is configured without handing out a token.
    const check = (headers: Record<string, string>) =>
      app.inject({ method: "POST", url: "/api/v1/github/app-check", headers });
    expect((await check({})).statusCode).toBe(401);
    const unchecked = await check(OPERATOR);
    expect(unchecked.statusCode).toBe(503);
    expect((unchecked.json() as { error: string }).error).toBe("github_app_not_configured");
    expect(JSON.stringify(unchecked.json())).not.toContain("token");
  });

  it("answers a refused installation token with its reason, not a 500", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const registered = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload: { name: "r", token: "secret-runner", runnerRole: "reviewer" },
    });
    const runnerId = (registered.json() as { runnerId: string }).runnerId;
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, runner_id, created_at, updated_at)
         VALUES ('run-96', 'github:96', 'verify', 'run-96:entry', 'reviewer', 'running', ?, datetime('now'), datetime('now'))`,
      )
      .run(runnerId);
    const saved = ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_APP_INSTALLATION_ID"].map(
      (name) => [name, process.env[name]] as const,
    );
    // A configured App whose key is not a key: GitHub is never reached and nothing is minted.
    process.env.GITHUB_APP_ID = "1";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "2";
    try {
      const refused = await app.inject({
        method: "POST",
        url: "/api/v1/github/installation-token",
        headers: { authorization: "Bearer secret-runner" },
      });
      expect(refused.statusCode).toBe(502);
      const body = refused.json() as { error: string; message: string };
      expect(body.error).toBe("installation_token_refused");
      expect(body.message.length).toBeGreaterThan(0);
      expect(JSON.stringify(body)).not.toContain("ghs_");
    } finally {
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("issues no token for a run whose lease has run out", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const registered = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload: { name: "r", token: "secret-runner", runnerRole: "reviewer" },
    });
    const runnerId = (registered.json() as { runnerId: string }).runnerId;
    const setLease = (lease: string | null) =>
      storage.db
        .prepare(
          `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, runner_id, lease_expires_at, created_at, updated_at)
           VALUES ('run-99', 'github:99', 'verify', 'run-99:entry', 'reviewer', 'running', ?, ?, datetime('now'), datetime('now'))
           ON CONFLICT(id) DO UPDATE SET lease_expires_at = excluded.lease_expires_at`,
        )
        .run(runnerId, lease);
    const ask = async () =>
      app.inject({
        method: "POST",
        url: "/api/v1/github/installation-token",
        headers: { authorization: "Bearer secret-runner" },
      });
    // The run is marked running, but nobody renewed its lease: its runner holds no run.
    setLease(new Date(Date.now() - 60_000).toISOString());
    const expired = await ask();
    expect(expired.statusCode).toBe(403);
    expect((expired.json() as { error: string }).error).toBe("no_active_run");
    // A live lease is a run; the control plane then answers about its App (none here).
    setLease(new Date(Date.now() + 60_000).toISOString());
    const live = await ask();
    expect(live.statusCode).toBe(503);
    expect((live.json() as { error: string }).error).toBe("github_app_not_configured");
    // A run claimed before leases existed keeps the old rule: it counts while its
    // runner is alive, and stops counting when the runner falls silent.
    setLease(null);
    expect((await ask()).statusCode).toBe(503);
    storage.db
      .prepare("UPDATE runners SET last_seen_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 10 * 60_000).toISOString(), runnerId);
    const silent = await ask();
    expect(silent.statusCode).toBe(403);
    expect((silent.json() as { error: string }).error).toBe("no_active_run");
  });

  it("lists and revokes runners with the operator token only", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const registered = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload: { name: "smoke", token: "smoke-token", runnerRole: "implementer" },
    });
    const runnerId = (registered.json() as { runnerId: string }).runnerId;
    expect((await app.inject({ method: "GET", url: "/api/v1/runners" })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/v1/runners",
          headers: { authorization: "Bearer smoke-token" },
        })
      ).statusCode,
    ).toBe(401);
    const list = await app.inject({ method: "GET", url: "/api/v1/runners", headers: OPERATOR });
    expect(list.statusCode).toBe(200);
    expect(
      (list.json() as { runners: { id: string; name: string; revoked: boolean }[] }).runners,
    ).toEqual([expect.objectContaining({ id: runnerId, name: "smoke", revoked: false })]);

    const revoked = await app.inject({
      method: "DELETE",
      url: `/api/v1/runners/${runnerId}`,
      headers: OPERATOR,
    });
    expect(revoked.statusCode).toBe(200);
    expect(
      (await app.inject({ method: "DELETE", url: "/api/v1/runners/nope", headers: OPERATOR }))
        .statusCode,
    ).toBe(404);
    // A revoked runner cannot authenticate, register again with its old token, or claim work.
    const heartbeat = await app.inject({
      method: "POST",
      url: "/api/v1/runners/heartbeat",
      headers: { authorization: "Bearer smoke-token" },
      payload: {},
    });
    expect(heartbeat.statusCode).toBe(401);
    const again = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload: { name: "smoke", token: "smoke-token", runnerRole: "implementer" },
    });
    expect(again.statusCode).toBe(403);
    expect((again.json() as { error: string }).error).toBe("runner_revoked");
  });

  it("resumes a runner that restarts with its saved token and refuses a role change", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const first = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload: { name: "long-running", token: "stable-token", runnerRole: "implementer" },
    });
    const again = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload: { name: "long-running", token: "stable-token", runnerRole: "implementer" },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    const list = await app.inject({ method: "GET", url: "/api/v1/runners", headers: OPERATOR });
    expect((list.json() as { runners: unknown[] }).runners).toHaveLength(1);
    const changed = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload: { name: "long-running", token: "stable-token", runnerRole: "reviewer" },
    });
    expect(changed.statusCode).toBe(409);
    expect((changed.json() as { error: string }).error).toBe("role_mismatch");
  });

  it("protects the board reads when MDT_BOARD_TOKEN is set", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    process.env.MDT_BOARD_TOKEN = "board-secret";
    try {
      for (const url of [
        "/api/v1/work-items",
        "/api/v1/runs",
        "/api/v1/runs/x/events",
        "/api/v1/work-items/x/gate",
      ]) {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
        expect(
          (
            await app.inject({
              method: "GET",
              url,
              headers: { authorization: "Bearer board-secret" },
            })
          ).statusCode,
        ).toBe(200);
      }
      expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
    } finally {
      delete process.env.MDT_BOARD_TOKEN;
    }
  });

  it("archives a smoke card so that it leaves the board and stays out of dispatch", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      "version: 0\nstages:\n  - name: Build\n    kind: agent\n    role: implementer\nroles:\n  implementer:\n    runtime: claude-code\n",
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const issue = {
      host: "github",
      hostId: "95",
      title: "PH1 gate smoke",
      body: "smoke",
      labels: ["agent:delegate", "stage:build"],
    };
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: issue,
    });
    expect((await app.inject({ method: "GET", url: "/api/v1/runs" })).json()).toMatchObject({
      runs: [expect.objectContaining({ workItemId: "github:95" })],
    });
    const archive = "/api/v1/work-items/github:95/archive";
    expect((await app.inject({ method: "POST", url: archive })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: archive, headers: OPERATOR })).statusCode).toBe(
      200,
    );
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/work-items/github:none/archive",
          headers: OPERATOR,
        })
      ).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/v1/runs" })).json()).toEqual({ runs: [] });
    expect((await app.inject({ method: "GET", url: "/api/v1/work-items" })).json()).toEqual({
      items: [],
    });
    // A later snapshot neither resurrects the card nor queues a second run.
    const later = await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: issue,
    });
    expect((later.json() as { result: { action: string; reason?: string } }).result).toEqual({
      action: "none",
      reason: "archived",
    });
    const runs = storage.db.prepare(`SELECT COUNT(*) AS n FROM runs`).get() as { n: number };
    expect(runs.n).toBe(1);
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
      headers: OPERATOR,
      payload: { name: "impl", token: "impl-tok", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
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
    expect((await claimFirstRun("impl-tok"))?.runId).toBe(id);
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
      headers: OPERATOR,
      payload: { name: "impl", token: "impl-tok2", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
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
    expect((await claimFirstRun("impl-tok2"))?.runId).toBe(id);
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
      headers: OPERATOR,
      payload: { name: "impl", token: "impl-secret", runnerRole: "implementer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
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
    expect((await claimFirstRun("impl-secret"))?.runId).toBe(runId);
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
      headers: OPERATOR,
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

  it("stays pending on a CI report that does not say the suites completed", async () => {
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
    const workItemId = "github:43";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, archived, updated_at)
         VALUES (?, 'github', '43', 'Draft', 'Criteria', 'x', 'verify', 'x', 0, 0, datetime('now'))`,
      )
      .run(workItemId);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 43, 'https://example/pr/43', 'head43abc', 'mdt/43', datetime('now'))`,
      )
      .run(workItemId);
    const report = (extra: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: "/api/v1/gates/ci",
        headers: OPERATOR,
        payload: {
          workItemId,
          headSha: "head43abc",
          checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
          ...extra,
        },
      });
    const missing = async () =>
      (
        (await app.inject({ method: "GET", url: "/api/v1/work-items/github:43/gate" })).json() as {
          gate: { missing: string[] };
        }
      ).gate.missing;
    // Check runs alone: a suite still running has them too.
    await report({});
    expect(await missing()).toContain("ci_success");
    await report({ suitesCompleted: false });
    expect(await missing()).toContain("ci_success");
    await report({ suitesCompleted: true });
    expect(await missing()).not.toContain("ci_success");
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
      headers: OPERATOR,
      payload: {
        workItemId,
        headSha: "sha42",
        checks: [
          { name: "verify", conclusion: "success", app: { slug: "github-actions" } },
          { name: "lint", conclusion: "failure", app: { slug: "github-actions" } },
        ],
        suitesCompleted: true,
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
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/smoke/pull-request",
      headers: OPERATOR,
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
  });

  it("refuses operator routes without the setup token and fails closed when none is set", async () => {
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
    const issue = {
      host: "github",
      hostId: "71",
      title: "Unauthorized",
      body: "Criteria",
      labels: ["agent:delegate", "stage:build"],
    };
    const postIssue = (headers: Record<string, string>) =>
      app.inject({
        method: "POST",
        url: "/api/v1/integrations/github/issues",
        headers,
        payload: issue,
      });
    expect((await postIssue({})).statusCode).toBe(401);
    expect((await postIssue({ authorization: "Bearer not-the-token" })).statusCode).toBe(401);
    const open = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl", token: "impl-open", runnerRole: "implementer" },
    });
    expect(open.statusCode).toBe(401);
    const anonymousCi = await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      payload: { workItemId: "github:71", headSha: "abc", checks: [] },
    });
    expect(anonymousCi.statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/v1/runs" })).json()).toEqual({ runs: [] });

    delete process.env.MDT_RUNNER_SETUP_TOKEN;
    expect((await postIssue({ authorization: "Bearer anything" })).statusCode).toBe(503);
    const noTokenRegister = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl2", token: "impl-two", runnerRole: "implementer" },
    });
    expect(noTokenRegister.statusCode).toBe(503);
    expect((noTokenRegister.json() as { error: string }).error).toBe("setup_token_not_configured");

    process.env.MDT_DEV_OPEN_REGISTRATION = "1";
    delete process.env.MDT_REVIEWER_SETUP_TOKEN;
    const devOpen = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "impl3", token: "impl-three", runnerRole: "implementer" },
    });
    expect(devOpen.statusCode).toBe(200);
    const devOpenReviewer = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      payload: { name: "rev3", token: "rev-three", runnerRole: "reviewer" },
    });
    expect(devOpenReviewer.statusCode).toBe(503);
    expect((devOpenReviewer.json() as { error: string }).error).toBe(
      "reviewer_setup_token_not_configured",
    );
  });

  it("registers a reviewer only with the reviewer setup token", async () => {
    delete process.env.MDT_REVIEWER_SETUP_TOKEN;
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const payload = { name: "rev", token: "rev-secret", runnerRole: "reviewer" };
    const notConfigured = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload,
    });
    expect(notConfigured.statusCode).toBe(503);
    expect((notConfigured.json() as { error: string }).error).toBe(
      "reviewer_setup_token_not_configured",
    );

    process.env.MDT_REVIEWER_SETUP_TOKEN = REVIEWER_SETUP_TOKEN;
    const wrongSecret = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: OPERATOR,
      payload,
    });
    expect(wrongSecret.statusCode).toBe(401);
    const accepted = await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload,
    });
    expect(accepted.statusCode).toBe(200);
  });

  it("records the explicit verdict sent with a reviewer run result and refuses other senders (T1.16)", async () => {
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
    const register = (headers: Record<string, string>, payload: Record<string, unknown>) =>
      app.inject({ method: "POST", url: "/api/v1/runners/register", headers, payload });
    expect(
      (
        await register(OPERATOR, {
          name: "impl",
          token: "impl-verdict",
          runnerRole: "implementer",
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await register(REVIEWER_OPERATOR, {
          name: "rev",
          token: "rev-verdict",
          runnerRole: "reviewer",
        })
      ).statusCode,
    ).toBe(200);
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: {
        host: "github",
        hostId: "73",
        title: "Verdict",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, base, updated_at)
         VALUES ('github:73', 73, 'https://example/pr/73', 'head73000', 'mdt/73', 'main', datetime('now'))`,
      )
      .run();
    const list = (await app.inject({ method: "GET", url: "/api/v1/runs" })).json() as {
      runs: { id: string; role: string | null }[];
    };
    const reviewRun = list.runs.find((run) => run.role === "reviewer");
    const runId = reviewRun?.id ?? "";
    expect(runId).toBeTruthy();

    const renew = await app.inject({
      method: "POST",
      url: "/api/v1/runners/heartbeat?claim=false",
      headers: { authorization: "Bearer rev-verdict" },
      payload: {},
    });
    expect(renew.statusCode).toBe(200);
    expect((renew.json() as { assignment?: unknown }).assignment).toBeNull();
    const assignment = await claimFirstRun("rev-verdict");
    expect(assignment?.runId).toBe(runId);
    expect(assignment).toMatchObject({ candidate: { headSha: "head73000", base: "main" } });

    const notOwner = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: { authorization: "Bearer impl-verdict" },
      payload: { status: "succeeded" },
    });
    expect(notOwner.statusCode).toBe(403);
    expect((notOwner.json() as { error: string }).error).toBe("run_not_owned");

    // A run that did not finish cannot open or close the gate, whatever verdict it carries.
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: {
        host: "github",
        hostId: "74",
        title: "Unfinished",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, base, updated_at)
         VALUES ('github:74', 74, 'https://example/pr/74', 'head74000', 'mdt/74', 'main', datetime('now'))`,
      )
      .run();
    const unfinished = await claimFirstRun("rev-verdict");
    expect(unfinished?.workItemId).toBe("github:74");
    const refused = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${unfinished?.runId ?? ""}/complete`,
      headers: { authorization: "Bearer rev-verdict" },
      payload: {
        status: "failed",
        verdict: { verdict: "pass", commitSha: "head74000", details: "trust me" },
      },
    });
    expect(refused.statusCode).toBe(200);
    expect((refused.json() as { verdict?: unknown }).verdict).toBeUndefined();
    const noVerdict = await app.inject({
      method: "GET",
      url: "/api/v1/work-items/github:74/gate",
    });
    expect((noVerdict.json() as { verdict?: unknown }).verdict).toBeNull();

    const accepted = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: { authorization: "Bearer rev-verdict" },
      payload: {
        status: "succeeded",
        events: [
          {
            eventType: "message",
            payload: { type: "message", role: "assistant", text: "Criterion 2 is not met." },
          },
        ],
        verdict: { verdict: "fail", commitSha: "head73000", details: "Criterion 2 is not met." },
      },
    });
    expect(accepted.statusCode).toBe(200);
    expect((accepted.json() as { verdict?: unknown }).verdict).toMatchObject({
      accepted: true,
      verdict: "fail",
      commitSha: "head73000",
    });
    const gate = await app.inject({ method: "GET", url: "/api/v1/work-items/github:73/gate" });
    // The gate answers with the verdict recorded for the current pull request head.
    expect((gate.json() as { gate?: { allowed: boolean } }).gate?.allowed).toBe(false);
    expect((gate.json() as { verdict?: { verdict: string; details?: string } }).verdict).toEqual(
      expect.objectContaining({ verdict: "fail", details: "Criterion 2 is not met." }),
    );
  });

  it("stops taking CI evidence from a caller once the GitHub App is configured", async () => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Verify
    kind: mixed
    role: reviewer
roles:
  reviewer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";
    try {
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/gates/ci",
        headers: OPERATOR,
        payload: {
          workItemId: "github:91",
          headSha: "head91abc",
          checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe("ci_ingest_disabled");
      const cached = storage.db
        .prepare(`SELECT COUNT(*) AS n FROM gate_ci_cache WHERE work_item_id = 'github:91'`)
        .get() as { n: number };
      expect(cached.n).toBe(0);
    } finally {
      delete process.env.GITHUB_APP_ID;
      delete process.env.GITHUB_APP_PRIVATE_KEY;
      delete process.env.GITHUB_APP_INSTALLATION_ID;
    }
  });

  it("records a manifest setup state and rejects weak values", async () => {
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const post = (headers: Record<string, string>, state: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/github/app-setup/state",
        headers,
        payload: { state },
      });
    expect((await post({}, "e".repeat(32))).statusCode).toBe(401);
    expect((await post(OPERATOR, "short")).statusCode).toBe(400);
    const saved = await post(OPERATOR, "e".repeat(32));
    expect(saved.statusCode).toBe(200);
    expect((saved.json() as { expiresAt: string }).expiresAt).toBeTruthy();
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

  it("refuses a manifest callback whose state was not recorded when auto-convert is on", async () => {
    const previous = process.env.MDT_GITHUB_APP_AUTO_CONVERT;
    const previousRoot = process.env.MDT_REPO_ROOT;
    const repoRoot = mkdtempSync(join(tmpdir(), "mdt-callback-"));
    mkdirSync(join(repoRoot, "scripts"));
    writeFileSync(
      join(repoRoot, "scripts", "convert-github-app-manifest.sh"),
      "#!/bin/sh\necho converted >&2\nexit 1\n",
      { mode: 0o755 },
    );
    process.env.MDT_GITHUB_APP_AUTO_CONVERT = "1";
    process.env.MDT_REPO_ROOT = repoRoot;
    try {
      const storage = openStorage(":memory:");
      app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
      const callback = (query: string) =>
        app.inject({ method: "GET", url: `/github/app/callback${query}` });
      const saved = await app.inject({
        method: "POST",
        url: "/api/v1/github/app-setup/state",
        headers: OPERATOR,
        payload: { state: "f".repeat(32) },
      });
      expect(saved.statusCode).toBe(200);
      const noState = await callback("?code=abc");
      expect(noState.statusCode).toBe(400);
      expect(noState.body).toContain("state_missing");
      const wrongState = await callback("?code=abc&state=eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee");
      expect(wrongState.statusCode).toBe(400);
      expect(wrongState.body).toContain("state_mismatch");
      const known = await callback("?code=abc&state=ffffffffffffffffffffffffffffffff");
      // The state was accepted; the stub converter then refuses, which is not this test's subject.
      expect(known.statusCode).toBe(500);
      const replay = await callback("?code=abc&state=ffffffffffffffffffffffffffffffff");
      expect(replay.statusCode).toBe(400);
      expect(replay.body).toContain("no_state_recorded");
    } finally {
      if (previous === undefined) delete process.env.MDT_GITHUB_APP_AUTO_CONVERT;
      else process.env.MDT_GITHUB_APP_AUTO_CONVERT = previous;
      if (previousRoot === undefined) delete process.env.MDT_REPO_ROOT;
      else process.env.MDT_REPO_ROOT = previousRoot;
      rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("repairs a missing verdict when a run result is delivered again", async () => {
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
    const workItemId = "github:91";
    const headSha = "head91abc";
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload: { name: "rev", token: "rev-secret", runnerRole: "reviewer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: {
        host: "github",
        hostId: "91",
        title: "Redelivery",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 9, 'https://example/pr/9', ?, 'mdt/91', datetime('now'))`,
      )
      .run(workItemId, headSha);
    await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      headers: OPERATOR,
      payload: {
        workItemId,
        headSha,
        checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        suitesCompleted: true,
      },
    });
    const held = await claimFirstRun("rev-secret");
    const runnerHeaders = { authorization: "Bearer rev-secret" };
    const deliver = () =>
      app.inject({
        method: "POST",
        url: `/api/v1/runs/${held?.runId}/complete`,
        headers: runnerHeaders,
        payload: { status: "succeeded", headSha, verdict: { verdict: "pass", commitSha: headSha } },
      });

    const first = await deliver();
    expect(first.statusCode).toBe(200);
    expect((first.json() as { verdict?: { accepted: boolean } }).verdict?.accepted).toBe(true);
    // The result was stored but the verdict was not (a crash between the two writes).
    storage.db.prepare(`DELETE FROM verdicts`).run();

    const again = await deliver();

    expect(again.statusCode).toBe(200);
    expect((again.json() as { duplicate: boolean }).duplicate).toBe(true);
    const stored = storage.db
      .prepare(`SELECT verdict, run_id FROM verdicts WHERE work_item_id = ? AND commit_sha = ?`)
      .all(workItemId, headSha) as { verdict: string; run_id: string | null }[];
    expect(stored).toEqual([{ verdict: "pass", run_id: held?.runId }]);
  });

  /** A Verify item with a candidate head and CI success, claimed by the test reviewer. */
  const claimedReviewerRun = async (hostId: string) => {
    const storage = openStorage(":memory:");
    loadPipelineFromString(
      storage,
      `
version: 0
stages:
  - name: Verify
    kind: mixed
    role: reviewer
roles:
  reviewer:
    runtime: claude-code
`,
    );
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const workItemId = `github:${hostId}`;
    const headSha = `head${hostId}abc`;
    await app.inject({
      method: "POST",
      url: "/api/v1/runners/register",
      headers: REVIEWER_OPERATOR,
      payload: { name: "rev", token: "rev-secret", runnerRole: "reviewer" },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/integrations/github/issues",
      headers: OPERATOR,
      payload: {
        host: "github",
        hostId,
        title: "Replay",
        body: "Criteria",
        labels: ["agent:delegate", "stage:verify"],
      },
    });
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 9, 'https://example/pr/9', ?, 'mdt/${hostId}', datetime('now'))`,
      )
      .run(workItemId, headSha);
    await app.inject({
      method: "POST",
      url: "/api/v1/gates/ci",
      headers: OPERATOR,
      payload: {
        workItemId,
        headSha,
        checks: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        suitesCompleted: true,
      },
    });
    const held = await claimFirstRun("rev-secret");
    if (!held?.runId) throw new Error("no run was claimed");
    return { storage, workItemId, headSha, runId: held.runId };
  };

  it("keeps a newer verdict when an older run result is delivered again", async () => {
    const { storage, workItemId, headSha, runId } = await claimedReviewerRun("97");
    const runnerHeaders = { authorization: "Bearer rev-secret" };
    const deliver = () =>
      app.inject({
        method: "POST",
        url: `/api/v1/runs/${runId}/complete`,
        headers: runnerHeaders,
        payload: { status: "succeeded", headSha, verdict: { verdict: "pass", commitSha: headSha } },
      });

    expect((await deliver()).statusCode).toBe(200);
    // A later reviewer run judged the same commit again, and rejected it.
    recordVerdict(
      storage,
      workItemId,
      headSha,
      "reviewer",
      "fail",
      "rev",
      "A later run found the criterion unmet.",
      undefined,
      "run-later",
    );

    const again = await deliver();

    expect((again.json() as { duplicate: boolean }).duplicate).toBe(true);
    const stored = storage.db
      .prepare(`SELECT verdict, run_id FROM verdicts WHERE work_item_id = ? AND commit_sha = ?`)
      .all(workItemId, headSha) as { verdict: string; run_id: string | null }[];
    expect(stored).toEqual([{ verdict: "fail", run_id: "run-later" }]);

    // The standalone route does not overwrite a verdict either.
    const standalone = await app.inject({
      method: "POST",
      url: "/api/v1/verdicts",
      headers: runnerHeaders,
      payload: { workItemId, commitSha: headSha, verdict: "pass" },
    });
    expect(standalone.statusCode).toBe(409);
    expect((standalone.json() as { error: string }).error).toBe("verdict_exists");
  });

  it("answers 400 for a result whose status is not a terminal status", async () => {
    const { storage, headSha, runId } = await claimedReviewerRun("98");
    const runnerHeaders = { authorization: "Bearer rev-secret" };

    const refused = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: runnerHeaders,
      payload: { status: "finished", headSha },
    });

    expect(refused.statusCode).toBe(400);
    expect((refused.json() as { error: string }).error).toBe("invalid_payload");
    const run = storage.db.prepare(`SELECT status FROM runs WHERE id = ?`).get(runId) as {
      status: string;
    };
    expect(run.status).toBe("running");
    // The same runner can still finish the run properly.
    const accepted = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: runnerHeaders,
      payload: { status: "succeeded", headSha },
    });
    expect(accepted.statusCode).toBe(200);
  });

  it("refuses a result that arrives after the run's lease expired", async () => {
    const { storage, workItemId, headSha, runId } = await claimedReviewerRun("99");
    storage.db
      .prepare(`UPDATE runs SET lease_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?`)
      .run(runId);

    const late = await app.inject({
      method: "POST",
      url: `/api/v1/runs/${runId}/complete`,
      headers: { authorization: "Bearer rev-secret" },
      payload: {
        status: "succeeded",
        headSha,
        verdict: { verdict: "pass", commitSha: headSha },
      },
    });

    expect(late.statusCode).toBe(409);
    expect((late.json() as { error: string }).error).toBe("run_lease_expired");
    const run = storage.db
      .prepare(`SELECT status, blocked_reason FROM runs WHERE id = ?`)
      .get(runId) as { status: string; blocked_reason: string | null };
    expect(run).toEqual({ status: "failed", blocked_reason: "lease_expired" });
    expect(
      storage.db
        .prepare(`SELECT COUNT(*) AS n FROM verdicts WHERE work_item_id = ?`)
        .get(workItemId),
    ).toEqual({ n: 0 });
  });

  it("registers an implementer with its own secret, which is no operator secret", async () => {
    process.env.MDT_IMPLEMENTER_SETUP_TOKEN = "impl-setup";
    const storage = openStorage(":memory:");
    app = buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" });
    const register = (token: string, name: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/runners/register",
        headers: { authorization: `Bearer ${token}` },
        payload: { name, token: `runner-${name}` },
      });

    // The runner host holds the runner secret only.
    expect((await register("impl-setup", "host-a")).statusCode).toBe(200);
    // The operator token does not register runners once the runner secret is set.
    expect((await register(SETUP_TOKEN, "host-b")).statusCode).toBe(401);
    // The runner secret does not open operator routes.
    const listed = await app.inject({
      method: "GET",
      url: "/api/v1/runners",
      headers: { authorization: "Bearer impl-setup" },
    });
    expect(listed.statusCode).toBe(401);
    expect(
      (await app.inject({ method: "GET", url: "/api/v1/runners", headers: OPERATOR })).statusCode,
    ).toBe(200);
    // Without a runner secret the operator token still registers implementers (existing installs).
    delete process.env.MDT_IMPLEMENTER_SETUP_TOKEN;
    expect((await register(SETUP_TOKEN, "host-c")).statusCode).toBe(200);
  });

  it("renews a run's lease only from the heartbeat of the runner that owns it", async () => {
    const previousLease = process.env.MDT_RUNNER_LEASE_MS;
    try {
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
        headers: OPERATOR,
        payload: { name: "owner", token: "owner-token" },
      });
      await app.inject({
        method: "POST",
        url: "/api/v1/runners/register",
        headers: OPERATOR,
        payload: { name: "other", token: "other-token" },
      });
      await app.inject({
        method: "POST",
        url: "/api/v1/integrations/github/issues",
        headers: OPERATOR,
        payload: {
          host: "github",
          hostId: "92",
          title: "Lease",
          body: "Criteria",
          labels: ["agent:delegate", "stage:build"],
        },
      });
      const held = await claimFirstRun("owner-token");
      expect(held?.workItemId).toBe("github:92");
      const deadline = () =>
        (
          storage.db
            .prepare(`SELECT lease_expires_at FROM runs WHERE id = ?`)
            .get(held?.runId ?? "") as {
            lease_expires_at: string;
          }
        ).lease_expires_at;
      const claimedAt = deadline();
      const beat = (token: string, payload: Record<string, unknown>) =>
        app.inject({
          method: "POST",
          url: "/api/v1/runners/heartbeat?claim=false",
          headers: { authorization: `Bearer ${token}` },
          payload,
        });

      // Another runner cannot extend the lease, and an unknown run id renews nothing.
      process.env.MDT_RUNNER_LEASE_MS = "120000";
      const stranger = await beat("other-token", { runId: held?.runId });
      expect((stranger.json() as { leaseRenewed: boolean }).leaseRenewed).toBe(false);
      expect(deadline()).toBe(claimedAt);
      const unknown = await beat("owner-token", { runId: "no-such-run" });
      expect((unknown.json() as { leaseRenewed: boolean }).leaseRenewed).toBe(false);

      const own = await beat("owner-token", { runId: held?.runId });

      expect((own.json() as { leaseRenewed: boolean }).leaseRenewed).toBe(true);
      expect(Date.parse(deadline())).toBeGreaterThan(Date.parse(claimedAt));
    } finally {
      if (previousLease === undefined) delete process.env.MDT_RUNNER_LEASE_MS;
      else process.env.MDT_RUNNER_LEASE_MS = previousLease;
    }
  });

  it("claims only the requested item's work", async () => {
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
      headers: OPERATOR,
      payload: { name: "one", token: "one-token" },
    });
    for (const hostId of ["93", "94"]) {
      await app.inject({
        method: "POST",
        url: "/api/v1/integrations/github/issues",
        headers: OPERATOR,
        payload: {
          host: "github",
          hostId,
          title: `Item ${hostId}`,
          body: "Criteria",
          labels: ["agent:delegate", "stage:build"],
        },
      });
    }
    const beat = (payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: "/api/v1/runners/heartbeat",
        headers: { authorization: "Bearer one-token" },
        payload,
      });

    const asked = await beat({ workItemId: "github:94" });
    expect(
      (asked.json() as { assignment: { workItemId: string } | null }).assignment?.workItemId,
    ).toBe("github:94");
    const next = await beat({});
    expect(
      (next.json() as { assignment: { workItemId: string } | null }).assignment?.workItemId,
    ).toBe("github:93");
    const none = await beat({ workItemId: "github:95" });
    expect((none.json() as { assignment: unknown }).assignment).toBeNull();
  });
});
