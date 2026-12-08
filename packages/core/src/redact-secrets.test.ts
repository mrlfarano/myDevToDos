import { describe, expect, it } from "vitest";
import { redactEventPayload, redactSecrets } from "./redact-secrets.js";

describe("redactSecrets", () => {
  it("redacts github installation tokens in strings", () => {
    expect(redactSecrets("token ghs_abc123")).not.toContain("ghs_abc123");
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
