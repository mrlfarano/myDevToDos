import type { Storage } from "@mydevtodos/storage";
import { appendEvent } from "@mydevtodos/storage";
import { recordCiStatus } from "./gates.js";
import { getPullRequest, upsertPullRequest } from "./github.js";
import { redactEventPayload } from "./redact-secrets.js";
import { type CompleteRunPayload, completeRun } from "./runners.js";
import { appendRunEvent, recordRunSegments } from "./runs.js";

export function finishRun(
  storage: Storage,
  runId: string,
  workItemId: string,
  payload: CompleteRunPayload,
): void {
  if (payload.events) {
    for (const event of payload.events) {
      appendRunEvent(storage, runId, event.eventType, redactEventPayload(event.payload));
    }
    recordRunSegments(storage, runId, payload.events, payload.sessionId ?? null);
  }
  if (payload.pullRequest) {
    const existing = getPullRequest(storage, workItemId);
    if (existing?.headSha && existing.headSha !== payload.pullRequest.headSha) {
      recordCiStatus(storage, workItemId, payload.pullRequest.headSha, "pending");
    }
    upsertPullRequest(storage, {
      workItemId,
      number: payload.pullRequest.number,
      url: payload.pullRequest.url,
      headSha: payload.pullRequest.headSha,
      branch: payload.pullRequest.branch,
      base: payload.pullRequest.base ?? null,
    });
    appendEvent(storage, workItemId, "pull_request.linked", {
      url: payload.pullRequest.url,
      headSha: payload.pullRequest.headSha,
    });
  }
  completeRun(storage, runId, payload);
}
