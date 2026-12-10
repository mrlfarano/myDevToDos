import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOpenIssues, nextPageUrl } from "./github-sync.js";

function issue(number: number, asPullRequest = false) {
  return {
    number,
    title: `Issue ${number}`,
    body: `Body ${number}`,
    labels: [{ name: "agent:delegate" }, { name: "stage:build" }],
    ...(asPullRequest ? { pull_request: { url: "https://example/pr" } } : {}),
  };
}

function page(items: unknown[], link?: string) {
  return new Response(JSON.stringify(items), {
    status: 200,
    headers: link ? { link } : {},
  });
}

describe("github-sync", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("finds the next page of a GitHub Link header", () => {
    expect(
      nextPageUrl(
        '<https://api.github.com/repos/o/r/issues?page=2>; rel="next", <https://api.github.com/repos/o/r/issues?page=5>; rel="last"',
      ),
    ).toBe("https://api.github.com/repos/o/r/issues?page=2");
    expect(nextPageUrl('<https://api.github.com/repos/o/r/issues?page=1>; rel="prev"')).toBeNull();
    expect(nextPageUrl(null)).toBeNull();
  });

  it("reads every page and leaves pull requests out", async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL) => {
      urls.push(String(input));
      if (urls.length === 1) {
        return page(
          Array.from({ length: 100 }, (_, i) => issue(i + 1)),
          '<https://api.github.com/repos/o/r/issues?state=open&per_page=100&page=2>; rel="next"',
        );
      }
      return page([issue(101), issue(102, true), { ...issue(103), labels: [{}] }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const issues = await fetchOpenIssues({ token: "t", owner: "o", repo: "r" });

    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("page=2");
    expect(issues).toHaveLength(102);
    expect(issues.at(-2)?.hostId).toBe("101");
    expect(issues.at(-1)?.hostId).toBe("103");
    expect(issues.at(-1)?.labels).toEqual([]);
    expect(issues[0]?.labels).toEqual(["agent:delegate", "stage:build"]);
    expect(issues.every((item) => item.host === "github" && item.observedAt)).toBe(true);
  });

  it("refuses to return part of a list longer than the page limit", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        const first = (calls - 1) * 100 + 1;
        return page(
          Array.from({ length: 100 }, (_, i) => issue(first + i)),
          `<https://api.github.com/repos/o/r/issues?state=open&per_page=100&page=${calls + 1}>; rel="next"`,
        );
      }),
    );

    // A partial list would move or hide items the sync never saw: the sync fails instead.
    await expect(fetchOpenIssues({ token: "t", owner: "o", repo: "r" })).rejects.toThrow(
      "more than 100 pages",
    );
    expect(calls).toBe(100);
  });

  it("stops reading when GitHub does not answer the issue list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 }),
      ),
    );

    await expect(fetchOpenIssues({ token: "t", owner: "o", repo: "r" })).rejects.toThrow(
      "GitHub issues list failed: HTTP 401",
    );
  });
});
