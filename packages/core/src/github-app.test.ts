import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAppJwt } from "./github-app.js";

describe("createAppJwt", () => {
  it("returns a three-part JWT for an RSA private key", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs1", format: "pem" }) as string;
    const jwt = createAppJwt({ appId: "12345", privateKey: pem, installationId: "99" });
    expect(jwt.split(".")).toHaveLength(3);
  });
});
