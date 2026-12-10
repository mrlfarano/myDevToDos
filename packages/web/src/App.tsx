import { useEffect, useState } from "react";

type Health = {
  status: string;
  service: string;
  version: string;
};

type GateState = { allowed: true } | { allowed: false; reason: string; missing: string[] };

type WorkItem = {
  id: string;
  hostId: string;
  title: string;
  stageKey: string | null;
  authorizationStale: boolean;
  gate?: GateState;
  pullRequest?: { url: string; headSha: string | null; number: number | null } | null;
  ciChecks?: { name: string; conclusion: string | null; app?: { slug?: string } | null }[];
  // Independent reviewer verdict for the pull request head; `current` is false when
  // the acceptance criteria changed after the verdict was given.
  verdict?: {
    verdict: "pass" | "fail";
    details: string | null;
    current: boolean;
  } | null;
};

type Run = {
  id: string;
  workItemId: string;
  stageKey: string;
  status: string;
  blockedReason: string | null;
};

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [items, setItems] = useState<WorkItem[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/health").then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<Health>;
      }),
      // An error body is not a list: a refused read (401, 503) shows as the error it is.
      fetch("/api/v1/work-items").then((response) => {
        if (!response.ok) throw new Error(`work items: HTTP ${response.status}`);
        return response.json() as Promise<{ items: WorkItem[] }>;
      }),
      fetch("/api/v1/runs").then((response) => {
        if (!response.ok) throw new Error(`runs: HTTP ${response.status}`);
        return response.json() as Promise<{ runs: Run[] }>;
      }),
    ])
      .then(([healthBody, workBody, runBody]) => {
        setHealth(healthBody);
        setItems(workBody.items);
        setRuns(runBody.runs);
      })
      .catch((cause: Error) => setError(cause.message));
  }, []);

  return (
    <main className="shell">
      <h1>myDevToDos</h1>
      <p className="lede">
        PH1 gate experiment: Build → Verify (CI + independent reviewer) → Review. Evidence for
        Verify is shown on each card.
      </p>
      <section className="panel" aria-live="polite">
        <h2>Work items</h2>
        {items.length === 0 && <p>No items synced yet.</p>}
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <strong>
                #{item.hostId} {item.title}
              </strong>
              {item.stageKey ? ` — stage:${item.stageKey}` : ""}
              {item.authorizationStale ? " (authorization stale)" : ""}
              {item.gate && !item.gate.allowed && (
                <div className="gate-missing">
                  Verify gate: missing{" "}
                  {item.gate.missing.map((key) => (
                    <code key={key}>{key}</code>
                  ))}
                </div>
              )}
              {item.gate?.allowed && item.stageKey?.toLowerCase() === "verify" && (
                <div className="gate-ok">Verify gate: ready for Review</div>
              )}
              {item.pullRequest?.url && (
                <div>
                  <a href={item.pullRequest.url}>Draft PR</a>
                  {item.pullRequest.headSha ? ` @ ${item.pullRequest.headSha.slice(0, 7)}` : ""}
                </div>
              )}
              {item.verdict && (
                <div className={item.verdict.verdict === "pass" ? "verdict-pass" : "verdict-fail"}>
                  Reviewer verdict: {item.verdict.verdict.toUpperCase()}
                  {!item.verdict.current && " (judged older criteria; a new review is needed)"}
                </div>
              )}
              {item.ciChecks && item.ciChecks.length > 0 && (
                <ul className="ci-checks">
                  {item.ciChecks.map((check) => (
                    <li key={check.name}>
                      <code>{check.name}</code> {check.conclusion ?? "pending"}
                      {check.app?.slug ? ` (${check.app.slug})` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2>Runs</h2>
        {runs.length === 0 && <p>No runs yet.</p>}
        <ul>
          {runs.map((run) => (
            <li key={run.id}>
              {run.status} on {run.stageKey}
              {run.blockedReason ? ` — ${run.blockedReason}` : ""}
            </li>
          ))}
        </ul>
      </section>
      <section className="panel" aria-live="polite">
        <h2>Control plane</h2>
        {error && <p className="bad">Could not reach API: {error}</p>}
        {health && (
          <dl>
            <div>
              <dt>Status</dt>
              <dd>{health.status}</dd>
            </div>
            <div>
              <dt>Service</dt>
              <dd>{health.service}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{health.version}</dd>
            </div>
          </dl>
        )}
        {!health && !error && <p>Checking health…</p>}
      </section>
      <p className="footer">
        Product docs: <a href="https://mrlfarano.github.io/myDevToDos/">GitHub Pages site</a>
      </p>
    </main>
  );
}
