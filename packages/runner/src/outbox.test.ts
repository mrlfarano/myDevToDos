import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";

// The outbox is prepared before the runner module reads its configuration.
const outbox = await mkdtemp(join(tmpdir(), "mdt-outbox-test-"));
process.env.MDT_RUNNER_OUTBOX = outbox;
process.env.MDT_RUNNER_NAME = "runner one";
process.env.MDT_RUNNER_TOKEN = "runner-token";
process.env.MDT_CONTROL_PLANE_URL = "http://127.0.0.1:9";

/** The control plane's answers per run; `null` means "not reachable". */
const answers = new Map<string, number | null>([
  ["run-accepted", 200],
  ["run-refused", 403],
  ["run-later", 503],
]);
const received: string[] = [];
const server = createServer((request, response) => {
  const runId = (request.url ?? "").split("/")[4] ?? "";
  received.push(runId);
  const status = answers.get(runId);
  response.statusCode = status ?? 503;
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(status === 200 ? { ok: true } : { error: "refused" }));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("no port");
process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${address.port}`;

const { replayOutbox } = await import("./runner.js");

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(outbox, { recursive: true, force: true });
});

it("keeps a refused result for the record and delivers the rest one runner at a time", async () => {
  const dir = join(outbox, "runner-one");
  await rm(dir, { recursive: true, force: true });
  received.length = 0;
  const entry = (name: string, runId: string) =>
    writeFile(
      join(dir, name),
      JSON.stringify({ runId, body: { status: "succeeded", sessionId: "s" } }),
    );
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "0-broken.json"), "{not json");
  await entry("1-run-accepted.json", "run-accepted");
  await entry("2-run-refused.json", "run-refused");
  await entry("3-run-later.json", "run-later");

  // The last entry is still refused for now: the replay stops there and reports it.
  await expect(replayOutbox()).rejects.toThrow("outbox not drained");

  expect(received).toEqual(["run-accepted", "run-refused", "run-later"]);
  const refused = join(dir, "refused");
  expect((await readdir(dir)).sort()).toEqual(["3-run-later.json", "refused"]);
  expect((await readdir(refused)).sort()).toEqual([
    "0-broken.json.unreadable",
    "2-run-refused.json",
  ]);
  expect(JSON.parse(await readFile(join(refused, "2-run-refused.json"), "utf8"))).toEqual({
    runId: "run-refused",
    body: { status: "succeeded", sessionId: "s" },
  });

  // Once the control plane takes the last result, only the record of refusals remains.
  answers.set("run-later", 200);
  await replayOutbox();

  expect(received).toEqual(["run-accepted", "run-refused", "run-later", "run-later"]);
  expect((await readdir(dir)).sort()).toEqual(["refused"]);
  expect((await readdir(refused)).sort()).toEqual([
    "0-broken.json.unreadable",
    "2-run-refused.json",
  ]);
  // The outbox belongs to this runner's name; the shared root holds nothing itself.
  expect((await readdir(outbox)).sort()).toEqual(["runner-one"]);
});
