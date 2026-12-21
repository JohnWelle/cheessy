import type { VercelRequest, VercelResponse } from "@vercel/node";
import { randomUUID } from "node:crypto";
import { admitDiagnosticGames } from "../server/services/diagnosticSessions.js";

const REPOSITORY = "JohnWelle/cheessy-doodles";
const BRANCH = "main";
const MAX_EVENTS = 20;
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 20;

type DiagnosticEvent = {
  source: "app" | "observer";
  at: string;
  buildId: string;
  sessionId?: string;
  data: Record<string, unknown>;
};
type GitHubContent = { sha?: string; content?: string };

const requestCounts = new Map<string, { startedAt: number; count: number }>();
const APP_FIELDS = new Set(["method", "endpoint", "status", "durationMs", "requestId", "outcome", "detail"]);
const OBSERVER_FIELDS = new Set([
  "gameType", "elapsedMs", "requestDurationMs", "upstreamDurationMs", "upstreamStatus",
  "serverObservedAt", "moveListLength", "httpStatus", "gameAvailable", "finished",
  "moveCount", "plyCount", "isLiveGame", "gameStartTime", "gameEndTime",
  "lastMoveTime", "parserStage", "error"
]);

function getClientKey(req: VercelRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  return (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0])?.trim() || "unknown";
}
function safeError(error: unknown): { name: string; message: string } {
  return {
    name: error instanceof Error ? error.name : "UnknownError",
    message: (error instanceof Error ? error.message : String(error)).slice(0, 1000)
  };
}
function log(requestId: string, vercelRequestId: string, stage: string, data: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ level: "info", operation: "diagnostics.upload", requestId, vercelRequestId, stage, ...data }));
}
function fail(res: VercelResponse, status: number, requestId: string, stage: string, error: string, detail?: Record<string, unknown>) {
  return res.status(status).json({ ok: false, requestId, stage, error, ...(detail ?? {}) });
}
function isDiagnosticEvent(value: unknown): value is DiagnosticEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  if (!((event.source === "app" || event.source === "observer")
    && typeof event.at === "string" && Number.isFinite(Date.parse(event.at))
    && typeof event.buildId === "string" && event.buildId.length <= 128
    && (event.sessionId === undefined || (typeof event.sessionId === "string" && /^\d{1,20}$/.test(event.sessionId)))
    && (event.source !== "observer" || typeof event.sessionId === "string")
    && !!event.data && typeof event.data === "object" && !Array.isArray(event.data))) return false;
  const allowed = event.source === "app" ? APP_FIELDS : OBSERVER_FIELDS;
  return Object.entries(event.data as Record<string, unknown>).every(([key, item]) =>
    allowed.has(key) && (item === null || typeof item === "number" || typeof item === "boolean"
      || (typeof item === "string" && item.length <= 1200))
  );
}
function rateLimited(key: string): boolean {
  const now = Date.now();
  const current = requestCounts.get(key);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    requestCounts.set(key, { startedAt: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > RATE_LIMIT;
}
async function githubRequest(path: string, token: string, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.github.com/repos/${REPOSITORY}/contents/${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {})
    }
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const requestIdHeader = req.headers["x-request-id"];
  const requestId = (Array.isArray(requestIdHeader) ? requestIdHeader[0] : requestIdHeader) || randomUUID();
  const vercelRequestIdHeader = req.headers["x-vercel-id"];
  const vercelRequestId = Array.isArray(vercelRequestIdHeader) ? vercelRequestIdHeader[0] : vercelRequestIdHeader || "unknown";
  const startedAt = Date.now();
  res.setHeader("x-request-id", requestId);
  log(requestId, vercelRequestId, "request.received", { method: req.method });

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return fail(res, 405, requestId, "request.method", "Method not allowed.");
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return fail(res, 403, requestId, "request.origin", "Cross-origin diagnostic writes are not allowed.");
    } catch {
      return fail(res, 403, requestId, "request.origin", "Invalid request origin.");
    }
  }
  if (rateLimited(getClientKey(req))) return fail(res, 429, requestId, "request.rate_limit", "Diagnostic upload rate limit exceeded.");

  const token = process.env.DOODLES_GITHUB_TOKEN;
  if (!token) {
    log(requestId, vercelRequestId, "config.missing", { tokenConfigured: false });
    return fail(res, 503, requestId, "config", "Diagnostic storage is not configured.", { tokenConfigured: false });
  }
  log(requestId, vercelRequestId, "config.checked", { tokenConfigured: true });

  let body: unknown;
  try { body = req.body && typeof req.body === "string" ? JSON.parse(req.body) : req.body; }
  catch { return fail(res, 400, requestId, "request.json", "Request body must be valid JSON."); }
  if (!body || typeof body !== "object" || !Array.isArray((body as { events?: unknown }).events)) {
    return fail(res, 400, requestId, "request.schema", "Expected an events array.");
  }
  const events = (body as { events: unknown[] }).events;
  if (events.length < 1 || events.length > MAX_EVENTS || !events.every(isDiagnosticEvent)) {
    return fail(res, 400, requestId, "request.validation", `Expected 1–${MAX_EVENTS} valid diagnostic events.`, { receivedEvents: events.length });
  }
  const validEvents = events as DiagnosticEvent[];
  log(requestId, vercelRequestId, "request.validated", { receivedEvents: validEvents.length });

  let admission: Awaited<ReturnType<typeof admitDiagnosticGames>>;
  try {
    const gameIds = validEvents.filter(event => event.source === "observer").map(event => event.sessionId as string);
    admission = await admitDiagnosticGames(gameIds);
    log(requestId, vercelRequestId, "registry.admitted", {
      observerEvents: gameIds.length, acceptedGameIds: admission.acceptedGameIds,
      rejectedGameIds: admission.rejectedGameIds, activeGameCount: admission.activeGameCount
    });
  } catch (error) {
    const detail = safeError(error);
    console.error(JSON.stringify({ level: "error", operation: "diagnostics.upload", requestId, vercelRequestId, stage: "registry.failed", ...detail }));
    return fail(res, 503, requestId, "registry", "The active diagnostic-game registry is unavailable.", { diagnostic: detail });
  }

  const acceptedEvents = validEvents.filter(event =>
    event.source === "app" || admission.acceptedGameIds.includes(event.sessionId as string)
  );
  const serialized = acceptedEvents.map(event => JSON.stringify(event)).join("\n") + (acceptedEvents.length ? "\n" : "");
  if (Buffer.byteLength(serialized, "utf8") > MAX_REQUEST_BYTES) {
    return fail(res, 413, requestId, "request.size", "Diagnostic batch is too large.", { receivedEvents: validEvents.length });
  }
  if (acceptedEvents.length === 0) {
    log(requestId, vercelRequestId, "complete.no_events_accepted", { rejectedGameIds: admission.rejectedGameIds, durationMs: Date.now() - startedAt });
    return res.status(200).json({ ok: true, requestId, written: 0, path: null, rejectedGameIds: admission.rejectedGameIds, activeGameCount: admission.activeGameCount, maxActiveGames: admission.maxActiveGames });
  }

  const date = new Date().toISOString().slice(0, 10);
  const path = `logs/${date}.jsonl`;
  const apiPath = `${path}?ref=${BRANCH}`;
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const currentResponse = await githubRequest(apiPath, token);
      const readRequestId = currentResponse.headers.get("x-github-request-id");
      log(requestId, vercelRequestId, "github.read", { status: currentResponse.status, githubRequestId: readRequestId, attempt: attempt + 1 });
      let existing = "";
      let sha: string | undefined;
      if (currentResponse.status === 200) {
        const current = await currentResponse.json() as GitHubContent;
        if (typeof current.content === "string") {
          existing = Buffer.from(current.content.replace(/\s/g, ""), "base64").toString("utf8");
        }
        sha = current.sha;
      } else if (currentResponse.status !== 404) {
        const bodyText = (await currentResponse.text()).slice(0, 1000);
        throw Object.assign(new Error(`GitHub read failed with HTTP ${currentResponse.status}: ${bodyText}`), {
          stage: "github.read", status: currentResponse.status, githubRequestId: readRequestId
        });
      }
      const combined = existing + serialized;
      if (Buffer.byteLength(combined, "utf8") > MAX_FILE_BYTES) {
        return fail(res, 507, requestId, "github.file_limit", "Today's diagnostic log reached its size limit.", { path, existingBytes: Buffer.byteLength(existing, "utf8"), incomingBytes: Buffer.byteLength(serialized, "utf8") });
      }
      const writeResponse = await githubRequest(path, token, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `Append diagnostic batch ${date}`,
          content: Buffer.from(combined, "utf8").toString("base64"),
          branch: BRANCH,
          ...(sha ? { sha } : {})
        })
      });
      const writeRequestId = writeResponse.headers.get("x-github-request-id");
      log(requestId, vercelRequestId, "github.write", { status: writeResponse.status, githubRequestId: writeRequestId, attempt: attempt + 1, bytes: Buffer.byteLength(serialized, "utf8") });
      if (writeResponse.ok) {
        const githubResult = await writeResponse.json() as { commit?: { sha?: string } };
        log(requestId, vercelRequestId, "complete.written", { written: acceptedEvents.length, path, commitSha: githubResult.commit?.sha, durationMs: Date.now() - startedAt });
        return res.status(200).json({
          ok: true, requestId, written: acceptedEvents.length, path,
          commitSha: githubResult.commit?.sha,
          githubRequestId: writeRequestId,
          rejectedGameIds: admission.rejectedGameIds,
          activeGameCount: admission.activeGameCount,
          maxActiveGames: admission.maxActiveGames
        });
      }
      if (writeResponse.status !== 409 && writeResponse.status !== 422) {
        const bodyText = (await writeResponse.text()).slice(0, 1000);
        throw Object.assign(new Error(`GitHub write failed with HTTP ${writeResponse.status}: ${bodyText}`), {
          stage: "github.write", status: writeResponse.status, githubRequestId: writeRequestId
        });
      }
    }
    log(requestId, vercelRequestId, "github.conflict_exhausted", { attempts: 3 });
    return fail(res, 409, requestId, "github.conflict", "Could not append diagnostics because the log changed concurrently. The client will retry.", { attempts: 3 });
  } catch (error) {
    const detail = safeError(error);
    const stage = error && typeof error === "object" && "stage" in error ? String((error as { stage: unknown }).stage) : "github.request";
    const status = error && typeof error === "object" && "status" in error ? (error as { status: unknown }).status : undefined;
    const githubRequestId = error && typeof error === "object" && "githubRequestId" in error ? (error as { githubRequestId: unknown }).githubRequestId : undefined;
    console.error(JSON.stringify({ level: "error", operation: "diagnostics.upload", requestId, vercelRequestId, stage, status, githubRequestId, ...detail }));
    return fail(res, 502, requestId, stage, "Could not write diagnostics to the companion repository.", { diagnostic: detail, upstreamStatus: status, githubRequestId });
  }
}
