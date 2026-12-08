import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDraftPullRequest, listCommitCheckRuns } from "./github-app.js";

describe("GitHub App REST helpers (T1.8)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("parses commit check-runs for card CI sync", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        check_runs: [
          {
            name: "ci",
            conclusion: "success",
            app: { slug: "github-actions" },
          },
          {
            name: "lint",
            conclusion: "skipped",
            app: { slug: "github-actions" },
          },
        ],
      }),
    });
    const runs = await listCommitCheckRuns({
      owner: "org",
      repo: "repo",
      ref: "abc",
      token: "ghs_test",
    });
    expect(runs).toHaveLength(2);
    expect(runs[0]?.name).toBe("ci");
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/commits/abc/check-runs");
  });

  it("creates draft pull request with draft flag", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ html_url: "https://github.com/org/repo/pull/9", number: 9 }),
    });
    const pr = await createDraftPullRequest({
      owner: "org",
      repo: "repo",
      title: "mdt: smoke",
      body: "links #1",
      head: "mdt/feature",
      base: "main",
      token: "ghs_test",
    });
    expect(pr.number).toBe(9);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as { draft: boolean };
    expect(body.draft).toBe(true);
  });

  it("surfaces HTTP errors from draft PR", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422 });
    await expect(
      createDraftPullRequest({
        owner: "org",
        repo: "repo",
        title: "t",
        body: "b",
        head: "h",
        base: "main",
        token: "ghs_test",
      }),
    ).rejects.toThrow(/draft PR failed/);
  });
});
