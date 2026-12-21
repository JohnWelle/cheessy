type DiagnosticSource = "app" | "observer";

type DiagnosticEvent = {
  source: DiagnosticSource;
  at: string;
  buildId: string;
  sessionId?: string;
  data: Record<string, unknown>;
};

declare const __BUILD_ID__: string;

const ENDPOINT = "/api/diagnostics";
const BATCH_SIZE = 20;
const FLUSH_INTERVAL_MS = 30_000;
const MAX_PENDING = 500;

let pending: DiagnosticEvent[] = [];
let timer: number | undefined;
let sending = false;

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
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: batch }),
      keepalive
    });
    if (!response.ok) throw new Error(`Diagnostic upload returned HTTP ${response.status}`);
    // A malformed success body must not cause an already-written batch to be retried.
    let result: { rejectedGameIds?: unknown } | undefined;
    try { result = await response.json() as { rejectedGameIds?: unknown }; } catch { /* ignore */ }
    if (Array.isArray(result?.rejectedGameIds) && result.rejectedGameIds.length > 0) {
      const gameIds = result.rejectedGameIds.filter((id): id is string => typeof id === "string");
      window.dispatchEvent(new CustomEvent("cheessy:diagnostics-rejected", { detail: { gameIds } }));
    }
  } catch {
    // Diagnostics must never interfere with the chess UI. Keep failed batches
    // for the next attempt, bounded so an offline tab cannot grow indefinitely.
    pending = [...batch, ...pending].slice(-MAX_PENDING);
  } finally {
    sending = false;
    if (pending.length > 0) scheduleFlush();
  }
}

export function queueDiagnostic(
  event: Omit<DiagnosticEvent, "buildId"> & { buildId?: string }
) {
  if (typeof window === "undefined") return;
  pending.push({
    ...event,
    buildId: event.buildId ?? (typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "unknown")
  });
  if (pending.length > MAX_PENDING) pending = pending.slice(-MAX_PENDING);
  if (pending.length >= BATCH_SIZE) void flush();
  else scheduleFlush();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flush(true); });
}
