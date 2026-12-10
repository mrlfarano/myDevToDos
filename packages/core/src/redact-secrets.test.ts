import { describe, expect, it } from "vitest";
import { redactEventPayload, redactSecrets } from "./redact-secrets.js";

describe("redactSecrets", () => {
  it("redacts github installation tokens in strings", () => {
    expect(redactSecrets("token ghs_abc123")).not.toContain("ghs_abc123");
  });

  it("redacts installation tokens of any length, including other alphabet characters", () => {
    const body = [..."abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ0123456789_-"]
      .map((c) => c.repeat(10))
      .join("");
    const token = `ghs_${body}`;
    expect(token.length).toBeGreaterThan(520);
    const out = redactSecrets(`Authorization: Bearer ${token} end`);
    expect(out).toBe("Authorization: Bearer [redacted] end");
  });

  it("stops an installation token at a character that cannot belong to it", () => {
    expect(redactSecrets("x-access-token:ghs_abc123@github.com/o/r.git")).toBe(
      "x-access-token:[redacted]@github.com/o/r.git",
    );
    expect(redactSecrets("see ghs_docs/README.md")).toBe("see [redacted]/README.md");
  });
});

describe("redactEventPayload", () => {
  it("redacts string fields on message payloads", () => {
    const out = redactEventPayload({
      type: "message",
      text: "push https://x-access-token:ghs_xyz@github.com/o/r.git",
    }) as { text: string };
    expect(out.text).not.toContain("ghs_xyz");
    expect(out.text).toContain("[redacted]");
  });
});
