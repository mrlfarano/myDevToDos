/** Shared API and health types for control plane, runner, and CLI. */

export type ServiceName = "control-plane" | "runner" | "web" | "cli";

export type HealthStatus = {
  status: "ok" | "degraded";
  service: ServiceName;
  version: string;
  checks?: Record<string, "ok" | "fail">;
};

export const PROTOCOL_VERSION = "0";
