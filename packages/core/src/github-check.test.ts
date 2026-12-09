import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gateCheckName } from "./gates.js";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs1", format: "pem" }) as string;

describe("publishGateCheck (T1.15)", () => {
  const fetchMock = vi.fn();
  let savedRepo: string | undefined;

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    process.env.GITHUB_APP_ID = "1";
    process.env.GITHUB_APP_PRIVATE_KEY = pem;
    process.env.GITHUB_APP_INSTALLATION_ID = "42";
    // A token is issued only for the repository the control plane serves.
    savedRepo = process.env.GITHUB_REPO;
    process.env.GITHUB_REPO = "repo";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    delete process.env.GITHUB_APP_INSTALLATION_ID;
    if (savedRepo === undefined) delete process.env.GITHUB_REPO;
    else process.env.GITHUB_REPO = savedRepo;
  });

  it("posts mydevtodos/gates check on head sha", async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ token: "ghs_gate", expires_at: "2026-01-01T00:00:00Z" }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const { publishGateCheck } = await import("./github-check.js");
    await publishGateCheck({
      owner: "org",
      repo: "repo",
      headSha: "deadbeef",
      conclusion: "success",
    });

    const checkCall = fetchMock.mock.calls[1];
    expect(checkCall).toBeDefined();
    expect(String(checkCall[0])).toContain("/check-runs");
    const init = checkCall[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as {
      name: string;
      head_sha: string;
      conclusion: string;
    };
    expect(body.name).toBe(gateCheckName());
    expect(body.head_sha).toBe("deadbeef");
    expect(body.conclusion).toBe("success");
  });
});
