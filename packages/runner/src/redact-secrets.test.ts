import { redactSecrets } from "@mydevtodos/core";
import { describe, expect, it } from "vitest";

describe("redactSecrets", () => {
  it("redacts installation tokens and push URLs", () => {
    const raw =
      "push failed https://x-access-token:ghs_abc123secret@github.com/org/repo.git and token ghs_abc123secret";
    expect(redactSecrets(raw)).not.toContain("ghs_abc123secret");
    expect(redactSecrets(raw)).toContain("[redacted]");
  });
});
