import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDraftPullRequest,
  createInstallationAccessToken,
  listCommitCheckRuns,
  servedRepositoryScope,
  TOKEN_PERMISSIONS,
} from "./github-app.js";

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

  it("refuses a list longer than the page limit instead of reading part of it", async () => {
    // Twenty full pages and still a next page: the list is not evaluated at all.
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => '<https://api.github.com/x?page=2>; rel="next"' },
      json: async () => ({
        check_runs: Array.from({ length: 100 }, (_, index) => ({ id: index })),
      }),
    });
    await expect(
      listCommitCheckRuns({ owner: "org", repo: "repo", ref: "abc", token: "ghs_test" }),
    ).rejects.toThrow("more than 20 pages; a partial list is not evaluated");
    expect(fetchMock).toHaveBeenCalledTimes(20);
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

  it("narrows each installation token to the permissions its caller needs", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const config = {
      appId: "123",
      privateKey: privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
      installationId: "456",
    };
    const previousOwner = process.env.GITHUB_OWNER;
    const previousRepo = process.env.GITHUB_REPO;
    try {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({ token: "ghs_test", expires_at: "later" }),
      });
      const mint = (permissions: Record<string, string>) =>
        createInstallationAccessToken(config, { permissions, ...servedRepositoryScope() });
      const bodyOf = (call: number) =>
        JSON.parse(
          String((fetchMock.mock.calls[call]?.[1] as RequestInit | undefined)?.body),
        ) as Record<string, unknown>;

      process.env.GITHUB_OWNER = "org";
      process.env.GITHUB_REPO = "repo";
      await mint(TOKEN_PERMISSIONS.reviewerRun);
      await mint(TOKEN_PERMISSIONS.implementerRun);
      await mint(TOKEN_PERMISSIONS.issueSync);
      delete process.env.GITHUB_REPO;
      expect(() => mint(TOKEN_PERMISSIONS.controlPlane)).toThrow("GITHUB_REPO is not set");
      // Three requests in all: without a served repository there is no fourth.
      expect(fetchMock).toHaveBeenCalledTimes(3);

      expect(fetchMock.mock.calls[0]?.[0]).toContain("/app/installations/456/access_tokens");
      // The repository scope is the bare name; GitHub refuses `owner/name`.
      expect(bodyOf(0)).toEqual({
        permissions: { contents: "read", pull_requests: "read" },
        repositories: ["repo"],
      });
      expect(bodyOf(1)).toEqual({
        permissions: { contents: "write", pull_requests: "write" },
        repositories: ["repo"],
      });
      expect(bodyOf(2)).toEqual({
        permissions: { issues: "read" },
        repositories: ["repo"],
      });
      expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    } finally {
      if (previousOwner === undefined) delete process.env.GITHUB_OWNER;
      else process.env.GITHUB_OWNER = previousOwner;
      if (previousRepo === undefined) delete process.env.GITHUB_REPO;
      else process.env.GITHUB_REPO = previousRepo;
    }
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
