import { type PipelineV0, parsePipelineYaml } from "@mydevtodos/pipeline";
import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { canLeaveVerify, getReviewerVerdict, recordCiStatus, recordVerdict } from "./gates.js";
import {
  evaluateCiChecks,
  getCiChecksForHead,
  isRequiredCiCheckName,
  refreshCiCacheFromChecks,
} from "./github.js";
import { criteriaDigest } from "./ids.js";
import { type IssueSnapshot, ingestIssueSnapshot } from "./store.js";

const PIPELINE: PipelineV0 = (() => {
  const parsed = parsePipelineYaml(`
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
`);
  if (!parsed.ok) throw new Error("fixture");
  return parsed.pipeline;
})();

/** A reviewer run of the item that ended the given way; verdicts name the run they came from. */
function reviewerRun(
  storage: ReturnType<typeof openStorage>,
  workItemId: string,
  status = "succeeded",
): string {
  const id = `run-${Math.random().toString(36).slice(2, 10)}`;
  // The run was assigned the item's candidate head and authorized criteria: a verdict
  // counts only when it agrees with both.
  const item = storage.db
    .prepare(
      `SELECT p.head_sha AS head, w.delegate_body_sha256 AS criteria
       FROM work_items w LEFT JOIN pull_requests p ON p.work_item_id = w.id WHERE w.id = ?`,
    )
    .get(workItemId) as { head: string | null; criteria: string | null };
  storage.db
    .prepare(
      `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, head_sha, criteria_sha256, created_at, updated_at)
       VALUES (?, ?, 'verify', ?, 'reviewer', ?, ?, ?, datetime('now'), datetime('now'))`,
    )
    .run(id, workItemId, `${id}:entry`, status, item.head, item.criteria);
  return id;
}

// Gate tests name one required check unless a test sets its own list.
beforeEach(() => {
  process.env.MDT_REQUIRED_CI_CHECKS = "ci";
});
afterEach(() => {
  delete process.env.MDT_REQUIRED_CI_CHECKS;
});

describe("verify gate", () => {
  it("refuses review without ci and verdict", () => {
    const storage = openStorage(":memory:");
    const id = "github:1";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '1', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    const gate = canLeaveVerify(storage, id);
    expect(gate.allowed).toBe(false);
    if (!gate.allowed) {
      expect(gate.missing).toContain("head_commit");
    }
    storage.db.close();
  });

  it("allows review when ci and verdict pass for current head", () => {
    const storage = openStorage(":memory:");
    const id = "github:2";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '2', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'https://example/pr/1', 'abc', 'branch', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "abc", "success");
    recordVerdict(
      storage,
      id,
      "abc",
      "reviewer",
      "pass",
      "reviewer-runner",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    const gate = canLeaveVerify(storage, id);
    expect(gate.allowed).toBe(true);
    storage.db.close();
  });

  it("does not count a verdict whose reviewer run did not succeed", () => {
    const storage = openStorage(":memory:");
    const id = "github:4";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '4', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'https://example/pr/1', 'abc', 'branch', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "abc", "success");
    const running = reviewerRun(storage, id, "running");
    recordVerdict(
      storage,
      id,
      "abc",
      "reviewer",
      "pass",
      "reviewer-runner",
      undefined,
      undefined,
      running,
    );
    expect(canLeaveVerify(storage, id).allowed).toBe(false);
    expect(getReviewerVerdict(storage, id, "abc")).toBeNull();
    storage.db.prepare(`UPDATE runs SET status = 'failed' WHERE id = ?`).run(running);
    expect(canLeaveVerify(storage, id).allowed).toBe(false);
    storage.db.prepare(`UPDATE runs SET status = 'succeeded' WHERE id = ?`).run(running);
    expect(canLeaveVerify(storage, id).allowed).toBe(true);
    storage.db.close();
  });

  it("counts a failed check as failure even when another required check passed", () => {
    process.env.MDT_REQUIRED_CI_CHECKS = "verify (22),verify (24)";
    const storage = openStorage(":memory:");
    const id = "github:3";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '3', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 2, 'https://example/pr/2', 'def', 'branch', datetime('now'))`,
      )
      .run(id);
    const producer = { slug: "github-actions" };
    // One failed job fails the check: an earlier version answered "pending" here.
    expect(
      evaluateCiChecks([
        { name: "verify (22)", conclusion: "success", app: producer },
        { name: "verify (24)", conclusion: "failure", app: producer },
      ]),
    ).toBe("failure");
    expect(
      evaluateCiChecks([
        { name: "verify (22)", conclusion: "success", app: producer },
        { name: "verify (24)", conclusion: "timed_out", app: producer },
      ]),
    ).toBe("failure");
    expect(
      evaluateCiChecks([
        { name: "verify (22)", conclusion: "success", app: producer },
        { name: "verify (24)", conclusion: null, app: producer },
      ]),
    ).toBe("pending");
    storage.db.close();
  });

  it("blocks label move to review via ingest when evidence missing", () => {
    const storage = openStorage(":memory:");
    const base: IssueSnapshot = {
      host: "github",
      hostId: "9",
      title: "x",
      body: "criteria",
      labels: ["agent:delegate", "stage:verify"],
      observedAt: "2026-12-08T12:00:00.000Z",
    };
    ingestIssueSnapshot(storage, PIPELINE, base);
    const result = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:review"],
      observedAt: "2026-12-08T12:01:00.000Z",
    });
    expect(result.action).toBe("gate_blocked");
    const item = storage.db
      .prepare(`SELECT stage_key FROM work_items WHERE host_id = '9'`)
      .get() as { stage_key: string };
    expect(item.stage_key).toBe("verify");
    storage.db.close();
  });

  it("judges a move to review by the authorization arriving with it, not the stored one", () => {
    const storage = openStorage(":memory:");
    const id = "github:19";
    const base: IssueSnapshot = {
      host: "github",
      hostId: "19",
      title: "x",
      body: "criteria",
      labels: ["agent:delegate", "stage:verify"],
      observedAt: "2026-12-08T12:00:00.000Z",
    };
    ingestIssueSnapshot(storage, PIPELINE, base);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'https://example/pr/19', 'abc1234', 'branch', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "abc1234", "success");
    recordVerdict(
      storage,
      id,
      "abc1234",
      "reviewer",
      "pass",
      "reviewer-runner",
      undefined,
      criteriaDigest("x", "criteria"),
      reviewerRun(storage, id),
    );
    expect(canLeaveVerify(storage, id).allowed).toBe(true);

    // The label move arrives together with a removed authorization.
    const revoked = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["stage:review"],
      observedAt: "2026-12-08T12:01:00.000Z",
    });
    expect(revoked).toMatchObject({ action: "gate_blocked", missing: ["authorization"] });

    // Authorized again; then the move arrives together with an edited body.
    ingestIssueSnapshot(storage, PIPELINE, { ...base, observedAt: "2026-12-08T12:02:00.000Z" });
    const edited = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      body: "different criteria",
      labels: ["agent:delegate", "stage:review"],
      observedAt: "2026-12-08T12:03:00.000Z",
    });
    expect(edited).toMatchObject({ action: "gate_blocked", missing: ["authorization"] });
    const item = storage.db
      .prepare(`SELECT stage_key, authorization_stale FROM work_items WHERE id = ?`)
      .get(id) as { stage_key: string; authorization_stale: number };
    expect(item.stage_key).toBe("verify");
    expect(item.authorization_stale).toBe(1);

    // Without a change to the issue, the same move enters Review.
    ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:verify"],
      observedAt: "2026-12-08T12:04:00.000Z",
    });
    const allowed = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:review"],
      observedAt: "2026-12-08T12:05:00.000Z",
    });
    expect(allowed.action).toBe("review_entered");
    storage.db.close();
  });

  it("counts a CI success only under the checks required now", () => {
    // A restart with a different list, or no list, makes every earlier success a
    // statement about other checks: it stops counting until a read under the
    // current list confirms it.
    const storage = openStorage(":memory:");
    const id = "github:22";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '22', 't', 'criteria', ?, 'verify', ?, 0, datetime('now'))`,
      )
      .run(id, criteriaDigest("x", "criteria"), criteriaDigest("x", "criteria"));
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'abc22ab', 'b', datetime('now'))`,
      )
      .run(id);
    recordVerdict(
      storage,
      id,
      "abc22ab",
      "reviewer",
      "pass",
      "r",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    process.env.MDT_REQUIRED_CI_CHECKS = "verify (22)";
    recordCiStatus(storage, id, "abc22ab", "success");
    expect(canLeaveVerify(storage, id).allowed).toBe(true);
    process.env.MDT_REQUIRED_CI_CHECKS = "verify (22),verify (24)";
    expect(canLeaveVerify(storage, id)).toMatchObject({
      allowed: false,
      missing: ["ci_success"],
    });
    recordCiStatus(storage, id, "abc22ab", "success");
    expect(canLeaveVerify(storage, id).allowed).toBe(true);
    delete process.env.MDT_REQUIRED_CI_CHECKS;
    expect(canLeaveVerify(storage, id)).toMatchObject({
      allowed: false,
      missing: ["ci_success"],
    });
    storage.db.close();
  });

  it("does not count a CI success stored before CI completion was required", () => {
    // A success from before the rule that GitHub Actions must report its suites
    // complete carries no evidence version: it is not a success under the rule now.
    const storage = openStorage(":memory:");
    const id = "github:23";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '23', 't', 'criteria', ?, 'verify', ?, 0, datetime('now'))`,
      )
      .run(id, criteriaDigest("x", "criteria"), criteriaDigest("x", "criteria"));
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'abc23ab', 'b', datetime('now'))`,
      )
      .run(id);
    recordVerdict(
      storage,
      id,
      "abc23ab",
      "reviewer",
      "pass",
      "r",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    recordCiStatus(storage, id, "abc23ab", "success");
    expect(canLeaveVerify(storage, id).allowed).toBe(true);
    storage.db.prepare(`UPDATE gate_ci_cache SET evidence_version = NULL`).run();
    expect(canLeaveVerify(storage, id)).toMatchObject({
      allowed: false,
      missing: ["ci_success"],
    });
    storage.db.close();
  });

  it("does not count a CI success that nobody confirmed within the maximum age", () => {
    // With an App configured, CI is read from GitHub: a success older than the cache's
    // maximum age says nothing about the head now, and stops counting until a read.
    const previous = ["GITHUB_APP_ID", "GITHUB_APP_PRIVATE_KEY", "GITHUB_APP_INSTALLATION_ID"].map(
      (name) => [name, process.env[name]] as const,
    );
    process.env.GITHUB_APP_ID = "1";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "1";
    try {
      const storage = openStorage(":memory:");
      const id = "github:21";
      storage.db
        .prepare(
          `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
           VALUES (?, 'github', '21', 't', 'criteria', ?, 'verify', ?, 0, datetime('now'))`,
        )
        .run(id, criteriaDigest("x", "criteria"), criteriaDigest("x", "criteria"));
      storage.db
        .prepare(
          `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
           VALUES (?, 1, 'u', 'abc21ab', 'b', datetime('now'))`,
        )
        .run(id);
      recordCiStatus(storage, id, "abc21ab", "success");
      recordVerdict(
        storage,
        id,
        "abc21ab",
        "reviewer",
        "pass",
        "r",
        undefined,
        undefined,
        reviewerRun(storage, id),
      );
      const age = (ms: number) =>
        storage.db
          .prepare("UPDATE gate_ci_cache SET updated_at = ? WHERE work_item_id = ?")
          .run(new Date(Date.now() - ms).toISOString(), id);
      age(16 * 60_000);
      const stale = canLeaveVerify(storage, id);
      expect(stale.allowed).toBe(false);
      if (!stale.allowed) expect(stale.missing).toEqual(["ci_success"]);
      age(60_000);
      const fresh = canLeaveVerify(storage, id);
      if (!fresh.allowed) expect(fresh.missing).not.toContain("ci_success");
    } finally {
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("applies the same maximum age to CI read with a token and no App", () => {
    // The age limit belongs to the evidence, not to the credential that read it.
    const names = [
      "GITHUB_APP_ID",
      "GITHUB_APP_PRIVATE_KEY",
      "GITHUB_APP_INSTALLATION_ID",
      "GITHUB_TOKEN",
    ];
    const previous = names.map((name) => [name, process.env[name]] as const);
    for (const name of names) delete process.env[name];
    process.env.GITHUB_TOKEN = "a-token-of-the-user";
    try {
      const storage = openStorage(":memory:");
      const id = "github:23";
      storage.db
        .prepare(
          `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
           VALUES (?, 'github', '23', 't', 'criteria', ?, 'verify', ?, 0, datetime('now'))`,
        )
        .run(id, criteriaDigest("x", "criteria"), criteriaDigest("x", "criteria"));
      storage.db
        .prepare(
          `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
           VALUES (?, 1, 'u', 'abc23ab', 'b', datetime('now'))`,
        )
        .run(id);
      recordCiStatus(storage, id, "abc23ab", "success");
      recordVerdict(
        storage,
        id,
        "abc23ab",
        "reviewer",
        "pass",
        "r",
        undefined,
        undefined,
        reviewerRun(storage, id),
      );
      storage.db
        .prepare("UPDATE gate_ci_cache SET updated_at = ? WHERE work_item_id = ?")
        .run(new Date(Date.now() - 24 * 60 * 60_000).toISOString(), id);
      const stale = canLeaveVerify(storage, id);
      expect(stale.allowed).toBe(false);
      if (!stale.allowed) expect(stale.missing).toEqual(["ci_success"]);
    } finally {
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("returns review_entered when gate allows label move to review", () => {
    const storage = openStorage(":memory:");
    const id = "github:10";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '10', 't', 'criteria', ?, 'verify', ?, 0, datetime('now'))`,
      )
      .run(id, criteriaDigest("x", "criteria"), criteriaDigest("x", "criteria"));
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'abc', 'b', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "abc", "success");
    recordVerdict(
      storage,
      id,
      "abc",
      "reviewer",
      "pass",
      "r",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    const base: IssueSnapshot = {
      host: "github",
      hostId: "10",
      title: "x",
      body: "criteria",
      labels: ["agent:delegate", "stage:verify"],
      observedAt: "2026-12-08T12:00:00.000Z",
    };
    ingestIssueSnapshot(storage, PIPELINE, base);
    const result = ingestIssueSnapshot(storage, PIPELINE, {
      ...base,
      labels: ["agent:delegate", "stage:review"],
      observedAt: "2026-12-08T12:01:00.000Z",
    });
    expect(result.action).toBe("review_entered");
    storage.db.close();
  });

  it("does not open the gate with a verdict that judged older criteria", () => {
    // A verdict is bound to the acceptance criteria it judged. Once the issue text
    // changes, the authorization is stale and the verdict no longer counts.
    const storage = openStorage(":memory:");
    const id = "github:11";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '11', 't', 'v1', ?, 'verify', ?, 0, datetime('now'))`,
      )
      .run(id, criteriaDigest("t", "v1"), criteriaDigest("t", "v1"));
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 2, 'u', 'abc', 'b', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "abc", "success");
    recordVerdict(
      storage,
      id,
      "abc",
      "reviewer",
      "pass",
      "r",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    expect(canLeaveVerify(storage, id).allowed).toBe(true);
    expect(getReviewerVerdict(storage, id, "abc")?.current).toBe(true);
    ingestIssueSnapshot(storage, PIPELINE, {
      host: "github",
      hostId: "11",
      title: "t",
      body: "v2 with a new criterion",
      labels: ["agent:delegate", "stage:verify"],
      observedAt: "2026-12-08T12:00:00.000Z",
    });
    const gate = canLeaveVerify(storage, id);
    expect(gate.allowed).toBe(false);
    if (gate.allowed) throw new Error("gate should be closed");
    expect(gate.missing).toContain("independent_verdict");
    expect(gate.missing).toContain("authorization");
    expect(getReviewerVerdict(storage, id, "abc")?.current).toBe(false);
    storage.db.close();
  });
});

describe("isRequiredCiCheckName", () => {
  it("matches bare and matrix GitHub Actions job names", () => {
    // The built-in rule applies only while no list is configured.
    delete process.env.MDT_REQUIRED_CI_CHECKS;
    expect(isRequiredCiCheckName("verify")).toBe(true);
    expect(isRequiredCiCheckName("verify (22)")).toBe(true);
    expect(isRequiredCiCheckName("deploy")).toBe(false);
  });
});

describe("ci check cache (T1.8)", () => {
  it("stores check names and conclusions for the card", () => {
    const storage = openStorage(":memory:");
    const id = "github:99";
    const checks = [
      { name: "ci", conclusion: "success", app: { slug: "github-actions" } },
      { name: "lint", conclusion: "skipped", app: { slug: "github-actions" } },
    ];
    refreshCiCacheFromChecks(storage, id, "abc", checks);
    expect(getCiChecksForHead(storage, id, "abc")).toEqual(checks);
    storage.db.close();
  });
});

describe("ci producer check", () => {
  it("does not count success from a non-actions producer named ci", () => {
    expect(
      evaluateCiChecks([{ name: "ci", conclusion: "success", app: { slug: "some-other-app" } }]),
    ).toBe("failure");
  });

  it("does not use ci success on a stale head sha", () => {
    const storage = openStorage(":memory:");
    const id = "github:3";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '3', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'new', 'b', datetime('now'))`,
      )
      .run(id);
    recordCiStatus(storage, id, "old", "success");
    recordVerdict(
      storage,
      id,
      "new",
      "reviewer",
      "pass",
      "r",
      undefined,
      undefined,
      reviewerRun(storage, id),
    );
    const gate = canLeaveVerify(storage, id);
    expect(gate.allowed).toBe(false);
    storage.db.close();
  });

  it("counts github-actions ci success", () => {
    process.env.MDT_REQUIRED_CI_CHECKS = "ci";
    try {
      expect(
        evaluateCiChecks([{ name: "ci", conclusion: "success", app: { slug: "github-actions" } }]),
      ).toBe("success");
    } finally {
      delete process.env.MDT_REQUIRED_CI_CHECKS;
    }
  });

  it("is never a success until the required names are configured", () => {
    // One job that passed proves nothing about the jobs that were never created.
    const passed = [
      { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
      { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
    ];
    delete process.env.MDT_REQUIRED_CI_CHECKS;
    expect(evaluateCiChecks(passed, { suitesCompleted: true })).toBe("pending");
    // A job that failed is still a failure, whatever is configured.
    expect(
      evaluateCiChecks(
        [
          { name: "verify (22)", conclusion: "failure", app: { slug: "github-actions" } },
          { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
        ],
        { suitesCompleted: true },
      ),
    ).toBe("failure");
  });

  it("requires every matrix verify job to succeed", () => {
    process.env.MDT_REQUIRED_CI_CHECKS = "verify (22),verify (24)";
    try {
      const bothOk = [
        { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
        { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
      ];
      expect(evaluateCiChecks(bothOk)).toBe("success");
      const onePending = [
        { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
        { name: "verify (24)", conclusion: null, app: { slug: "github-actions" } },
      ];
      expect(evaluateCiChecks(onePending)).toBe("pending");
      // The job that was never created keeps the result pending too, and a failed one
      // of the required names is a failure even while another is missing.
      expect(evaluateCiChecks([bothOk[0]])).toBe("pending");
      expect(evaluateCiChecks([{ ...bothOk[0], conclusion: "failure" }])).toBe("failure");
    } finally {
      delete process.env.MDT_REQUIRED_CI_CHECKS;
    }
  });

  it("does not count skipped or neutral ci conclusions (T1.15 acc #4)", () => {
    expect(
      evaluateCiChecks([{ name: "ci", conclusion: "skipped", app: { slug: "github-actions" } }]),
    ).toBe("failure");
    expect(
      evaluateCiChecks([{ name: "ci", conclusion: "neutral", app: { slug: "github-actions" } }]),
    ).toBe("failure");
  });
});
