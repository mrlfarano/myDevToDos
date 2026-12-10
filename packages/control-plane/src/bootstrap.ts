import { expireLostRuns, resolveRunnerLeaseMs, resyncGateItems } from "@mydevtodos/core";
import type { Storage } from "@mydevtodos/storage";
import type { FastifyInstance } from "fastify";

/** Default interval for re-reading CI of items waiting in Verify (T5.4 replaces it with webhooks). */
export const DEFAULT_CI_SYNC_INTERVAL_MS = 60_000;
/** Default interval for failing runs whose runner missed its lease (T1.5). */
export const DEFAULT_LEASE_SWEEP_INTERVAL_MS = 30_000;

export function resolveCiSyncIntervalMs(value = process.env.MDT_CI_SYNC_INTERVAL_MS): number {
  if (value === undefined || value === "") return DEFAULT_CI_SYNC_INTERVAL_MS;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_CI_SYNC_INTERVAL_MS;
}

export function resolveLeaseSweepIntervalMs(
  value = process.env.MDT_LEASE_SWEEP_INTERVAL_MS,
): number {
  if (value === undefined || value === "") return DEFAULT_LEASE_SWEEP_INTERVAL_MS;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_LEASE_SWEEP_INTERVAL_MS;
}

function startLoop(intervalMs: number, work: () => Promise<unknown>): () => void {
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (stopped || running) return;
    running = true;
    try {
      await work();
    } catch {
      // logged by the caller's next successful tick; never crash the loop
    } finally {
      running = false;
    }
  };
  if (intervalMs > 0) {
    void tick();
    const timer = setInterval(() => void tick(), intervalMs);
    timer.unref();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }
  return () => {
    stopped = true;
  };
}

/**
 * Starts the periodic CI re-read. Runs once immediately, then every interval.
 * An interval of 0 keeps the loop off. Returns a function that stops it.
 */
export function startCiSyncLoop(storage: Storage, intervalMs: number): () => void {
  const stop = startLoop(intervalMs, () => resyncGateItems(storage));
  return () => stop();
}

/**
 * Fails runs whose runner stopped heartbeating for longer than the lease, whether or
 * not any other runner is online to notice. An interval of 0 keeps the loop off.
 */
export function startLeaseSweepLoop(storage: Storage, intervalMs: number): () => void {
  return startLoop(intervalMs, () => {
    expireLostRuns(storage, resolveRunnerLeaseMs());
    return Promise.resolve();
  });
}

export async function startApp(
  app: FastifyInstance,
  port: number,
  options: {
    storage?: Storage;
    ciSyncIntervalMs?: number;
    leaseSweepIntervalMs?: number;
  } = {},
) {
  if (options.storage) {
    const stopSync = startCiSyncLoop(
      options.storage,
      options.ciSyncIntervalMs ?? resolveCiSyncIntervalMs(),
    );
    const stopSweep = startLeaseSweepLoop(
      options.storage,
      options.leaseSweepIntervalMs ?? resolveLeaseSweepIntervalMs(),
    );
    // Hooks must be registered before listen; Fastify refuses them afterwards.
    app.addHook("onClose", async () => {
      stopSync();
      stopSweep();
    });
  }
  await app.listen({ port, host: "0.0.0.0" });
  return app;
}
