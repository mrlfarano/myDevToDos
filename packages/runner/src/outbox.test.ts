import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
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
  ["run-repeated", 409],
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

const { fitResultBody, replayOutbox } = await import("./runner.js");
const { assertPublishMode } = await import("./execute-run.js");

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(outbox, { recursive: true, force: true });
});

it("keeps a refused result for the record and delivers the rest one runner at a time", async () => {
  // One directory per runner name and control plane.
  const dir = join(
    outbox,
    `runner-one-${createHash("sha256")
      .update(`runner one\n${process.env.MDT_CONTROL_PLANE_URL ?? ""}`)
      .digest("hex")
      .slice(0, 12)}`,
  );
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
  await entry("3-run-repeated.json", "run-repeated");
  await entry("4-run-later.json", "run-later");

  // The last entry is still refused for now: the replay stops there and reports it.
  await expect(replayOutbox()).rejects.toThrow("outbox not drained");

  expect(received).toEqual(["run-accepted", "run-refused", "run-repeated", "run-later"]);
  const refused = join(dir, "refused");
  expect((await readdir(dir)).sort()).toEqual(["4-run-later.json", "refused"]);
  // A run that the control plane reports as already finished keeps this result on
  // record: that answer does not say whose result it holds.
  expect((await readdir(refused)).sort()).toEqual([
    "0-broken.json.unreadable",
    "2-run-refused.json",
    "3-run-repeated.json",
  ]);
  expect(JSON.parse(await readFile(join(refused, "2-run-refused.json"), "utf8"))).toEqual({
    runId: "run-refused",
    body: { status: "succeeded", sessionId: "s" },
  });

  // Once the control plane takes the last result, only the record of refusals remains.
  answers.set("run-later", 200);
  await replayOutbox();

  expect(received).toEqual([
    "run-accepted",
    "run-refused",
    "run-repeated",
    "run-later",
    "run-later",
  ]);
  expect((await readdir(dir)).sort()).toEqual(["refused"]);
  expect((await readdir(refused)).sort()).toEqual([
    "0-broken.json.unreadable",
    "2-run-refused.json",
    "3-run-repeated.json",
  ]);
  // The outbox belongs to this runner's name; the shared root holds nothing itself.
  expect((await readdir(outbox)).sort()).toEqual([basename(dir)]);
});

it("trims a result that is too large to deliver from its oldest events and says so", () => {
  const events = Array.from({ length: 2000 }, (_, index) => ({
    eventType: "message",
    payload: { index, text: "x".repeat(40_000) },
  }));
  const body = fitResultBody({ status: "succeeded", events });
  const fitted = body.events as { payload: { index: number } }[];
  expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(32 * 1024 * 1024);
  expect(fitted.length).toBeGreaterThan(0);
  expect(fitted.length).toBeLessThan(events.length);
  // The newest events are the ones kept, and the run record says how many are missing.
  expect(fitted.at(-1)?.payload.index).toBe(1999);
  expect(body.eventsDropped).toBe(events.length - fitted.length);
  expect(fitResultBody({ status: "succeeded", events: events.slice(0, 2) })).toEqual({
    status: "succeeded",
    events: events.slice(0, 2),
  });
});

it("cuts the one event that is over the limit by itself, and says so", () => {
  const events = [
    { eventType: "message", payload: { index: 0, text: "y".repeat(40 * 1024 * 1024) } },
  ];
  const body = fitResultBody({ status: "succeeded", events });
  expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(2000);
  expect(body.eventsDropped).toBe(1);
  expect(body.events).toEqual([
    {
      eventType: "run.events_truncated",
      payload: { message: expect.stringContaining("did not fit"), dropped: 1 },
    },
  ]);
});

it("accepts only the two publish modes", () => {
  delete process.env.MDT_PUBLISH_MODE;
  expect(assertPublishMode()).toBe("app");
  process.env.MDT_PUBLISH_MODE = "gh";
  expect(assertPublishMode()).toBe("gh");
  process.env.MDT_PUBLISH_MODE = "everything";
  expect(() => assertPublishMode()).toThrow('MDT_PUBLISH_MODE is "everything"');
  delete process.env.MDT_PUBLISH_MODE;
});
