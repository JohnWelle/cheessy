type DiagnosticSource = "app" | "observer";
type DiagnosticEvent = {
  source: DiagnosticSource;
  at: string;
  buildId: string;
  sessionId?: string;
  data: Record<string, unknown>;
};
export type DiagnosticsTransportEvent = {
  at: string;
  stage: string;
  requestId?: string;
  batchSize?: number;
  queueDepth: number;
  durationMs?: number;
  httpStatus?: number;
  outcome?: string;
  detail?: string;
  retryCount?: number;
  written?: number;
  path?: string | null;
  githubRequestId?: string;
};
declare const __BUILD_ID__: string;
const ENDPOINT = "/api/diagnostics";
const BATCH_SIZE = 20;
const FLUSH_INTERVAL_MS = 30_000;
const MAX_PENDING = 500;
let pending: DiagnosticEvent[] = [];
let timer: number | undefined;
let sending = false;
let retryCount = 0;
let lastAttemptAt: string | null = null;
let lastSuccessAt: string | null = null;
let lastFailure: string | null = null;
let droppedEvents = 0;

function publish(stage: string, detail: Partial<DiagnosticsTransportEvent> = {}) {
  if (typeof window === "undefined") return;
  const event: DiagnosticsTransportEvent = {
    at: new Date().toISOString(), stage, queueDepth: pending.length, retryCount,
    ...detail
  };
  window.dispatchEvent(new CustomEvent("cheessy:diagnostics-transport", { detail: event }));
}
function scheduleFlush() {
  if (timer !== undefined || typeof window === "undefined") return;
  timer = window.setTimeout(() => {
    timer = undefined;
    void flush();
  }, FLUSH_INTERVAL_MS);
}
async function flush(keepalive = false) {
  if (sending || pending.length === 0 || typeof window === "undefined") return;
  sending = true;
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timer = undefined;
  }
  const batch = pending.splice(0, BATCH_SIZE);
  const requestId = crypto.randomUUID();
  const started = performance.now();
  lastAttemptAt = new Date().toISOString();
  publish("upload.started", { requestId, batchSize: batch.length, outcome: keepalive ? "pagehide/keepalive" : "scheduled" });
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-request-id": requestId },
      body: JSON.stringify({ events: batch }),
      keepalive
    });
    const bodyText = await response.text();
    let result: Record<string, unknown> = {};
    try { result = JSON.parse(bodyText) as Record<string, unknown>; } catch { /* preserve raw response below */ }
    const durationMs = Math.round(performance.now() - started);
    if (!response.ok) {
      const detail = typeof result.error === "string" ? result.error : bodyText.slice(0, 1000) || response.statusText;
      const stage = typeof result.stage === "string" ? result.stage : "http.response";
      throw Object.assign(new Error(detail), { httpStatus: response.status, serverStage: stage, serverRequestId: result.requestId });
    }
    retryCount = 0;
    lastSuccessAt = new Date().toISOString();
    lastFailure = null;
    publish("upload.acknowledged", {
      requestId: typeof result.requestId === "string" ? result.requestId : requestId,
      batchSize: batch.length, durationMs, httpStatus: response.status,
      written: typeof result.written === "number" ? result.written : undefined,
      path: typeof result.path === "string" ? result.path : null,
      githubRequestId: typeof result.githubRequestId === "string" ? result.githubRequestId : undefined,
      outcome: result.ok === true ? "server acknowledged batch" : "HTTP success; response missing ok flag"
    });
    if (Array.isArray(result.rejectedGameIds) && result.rejectedGameIds.length > 0) {
      const gameIds = result.rejectedGameIds.filter((id): id is string => typeof id === "string");
      window.dispatchEvent(new CustomEvent("cheessy:diagnostics-rejected", { detail: { gameIds } }));
    }
  } catch (error) {
    retryCount += 1;
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    lastFailure = detail;
    pending = [...batch, ...pending].slice(-MAX_PENDING);
    const failure = error as Error & { httpStatus?: number; serverStage?: string; serverRequestId?: string };
    publish("upload.failed", {
      requestId: failure.serverRequestId || requestId,
      batchSize: batch.length, durationMs: Math.round(performance.now() - started),
      httpStatus: failure.httpStatus,
      outcome: failure.serverStage || "network/transport",
      detail, retryCount
    });
  } finally {
    sending = false;
    if (pending.length > 0) scheduleFlush();
    else publish("queue.idle");
  }
}
export function queueDiagnostic(event: Omit<DiagnosticEvent, "buildId"> & { buildId?: string }) {
  if (typeof window === "undefined") return;
  pending.push({
    ...event,
    buildId: event.buildId ?? (typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "unknown")
  });
  if (pending.length > MAX_PENDING) {
    const dropped = pending.length - MAX_PENDING;
    pending = pending.slice(-MAX_PENDING);
    droppedEvents += dropped;
    publish("queue.overflow", { outcome: "oldest events dropped", detail: `${dropped} events dropped; total dropped ${droppedEvents}` });
  } else {
    publish("queue.enqueued", { outcome: event.source, batchSize: pending.length });
  }
  if (pending.length >= BATCH_SIZE) void flush();
  else scheduleFlush();
}
export function getDiagnosticsTransportSnapshot() {
  return { queueDepth: pending.length, sending, retryCount, lastAttemptAt, lastSuccessAt, lastFailure, droppedEvents };
}
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flush(true); });
}
