import type { VercelRequest, VercelResponse } from "@vercel/node";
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

function getClientKey(req: VercelRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  return (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0])?.trim() || "unknown";
}

const APP_FIELDS = new Set(["method", "endpoint", "status", "durationMs", "requestId", "outcome", "detail"]);
const OBSERVER_FIELDS = new Set([
  "gameType", "elapsedMs", "requestDurationMs", "upstreamDurationMs", "upstreamStatus",
  "serverObservedAt", "moveListLength", "httpStatus", "gameAvailable", "finished",
  "moveCount", "plyCount", "isLiveGame", "gameStartTime", "gameEndTime",
  "lastMoveTime", "parserStage", "error"
]);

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
    allowed.has(key) && (
      item === null || typeof item === "number" || typeof item === "boolean"
      || (typeof item === "string" && item.length <= 1200)
    )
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
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }

  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host && new URL(origin).host !== host) {
    return res.status(403).json({ error: "Cross-origin diagnostic writes are not allowed." });
  }
  if (rateLimited(getClientKey(req))) return res.status(429).json({ error: "Diagnostic upload rate limit exceeded." });

  const token = process.env.DOODLES_GITHUB_TOKEN;
  if (!token) return res.status(503).json({ error: "Diagnostic storage is not configured." });

  let body: unknown;
  try { body = req.body && typeof req.body === "string" ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).json({ error: "Request body must be valid JSON." }); }
  if (!body || typeof body !== "object" || !Array.isArray((body as { events?: unknown }).events)) {
    return res.status(400).json({ error: "Expected an events array." });
  }
  const events = (body as { events: unknown[] }).events;
  if (events.length < 1 || events.length > MAX_EVENTS || !events.every(isDiagnosticEvent)) {
    return res.status(400).json({ error: `Expected 1–${MAX_EVENTS} valid diagnostic events.` });
  }
  const validEvents = events as DiagnosticEvent[];

  let admission: Awaited<ReturnType<typeof admitDiagnosticGames>>;
  try {
    const gameIds = validEvents
      .filter(event => event.source === "observer")
      .map(event => event.sessionId as string);
    admission = await admitDiagnosticGames(gameIds);
  } catch {
    return res.status(503).json({ error: "The active diagnostic-game registry is unavailable." });
  }

  // App diagnostics are independent of game slots. Observer events are only
  // persisted for game IDs admitted by the shared five-game registry.
  const acceptedEvents = validEvents.filter(event =>
    event.source === "app" || admission.acceptedGameIds.includes(event.sessionId as string)
  );
  const serialized = acceptedEvents.map(event => JSON.stringify(event)).join("\n")
    + (acceptedEvents.length ? "\n" : "");
  if (Buffer.byteLength(serialized, "utf8") > MAX_REQUEST_BYTES) {
    return res.status(413).json({ error: "Diagnostic batch is too large." });
  }
  const rejectedGameIds = admission.rejectedGameIds;
  if (acceptedEvents.length === 0) {
    return res.status(200).json({
      written: 0, path: null, rejectedGameIds,
      activeGameCount: admission.activeGameCount,
      maxActiveGames: admission.maxActiveGames
    });
  }
  const date = new Date().toISOString().slice(0, 10);
  const path = `logs/${date}.jsonl`;
  const apiPath = `${path}?ref=${BRANCH}`;

  try {
    // Contents API updates are read/modify/write. Retry SHA conflicts caused by
    // overlapping batches from multiple tabs or concurrent Vercel invocations.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const currentResponse = await githubRequest(apiPath, token);
      let existing = "";
      let sha: string | undefined;
      if (currentResponse.status === 200) {
        const current = await currentResponse.json() as GitHubContent;
        if (typeof current.content === "string") {
          existing = Buffer.from(current.content.replace(/\s/g, ""), "base64").toString("utf8");
        }
        sha = current.sha;
      } else if (currentResponse.status !== 404) {
        throw new Error(`GitHub read failed with HTTP ${currentResponse.status}`);
      }

      const combined = existing + serialized;
      if (Buffer.byteLength(combined, "utf8") > MAX_FILE_BYTES) {
        return res.status(507).json({ error: "Today's diagnostic log reached its size limit." });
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
      if (writeResponse.ok) {
        return res.status(200).json({
          written: acceptedEvents.length, path, rejectedGameIds,
          activeGameCount: admission.activeGameCount,
          maxActiveGames: admission.maxActiveGames
        });
      }
      if (writeResponse.status !== 409 && writeResponse.status !== 422) {
        throw new Error(`GitHub write failed with HTTP ${writeResponse.status}`);
      }
    }
    return res.status(409).json({ error: "Could not append diagnostics because the log changed concurrently. The client will retry." });
  } catch {
    return res.status(502).json({ error: "Could not write diagnostics to the companion repository." });
  }
}
