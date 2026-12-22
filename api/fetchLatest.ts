import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { chessComImporter } from "../server/importers/chesscom.js";
import { normalizeImportedGame } from "../server/transformers/game.js";
import { listGames, saveGamesWithStats } from "../server/services/store.js";
import type { Game } from "../src/types.js";

// Deliberately disabled while the endpoint is being exercised manually.
// These are explicit extension points, not active protections.
const COOLDOWN_ENABLED = false;
const RATE_LIMIT_ENABLED = false;

function requestId(req: VercelRequest): string {
  const supplied = req.headers["x-request-id"];
  return typeof supplied === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(supplied) ? supplied : randomUUID();
}

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function latestDate(games: Game[]): string | null {
  return games.reduce<string | null>((latest, game) => {
    if (!validDate(game.date)) return latest;
    return latest === null || game.date > latest ? game.date : latest;
  }, null);
}

function dateRange(games: Game[]): { first: string | null; last: string | null } {
  const dates = games.map(game => game.date).filter(validDate).sort();
  return { first: dates[0] ?? null, last: dates[dates.length - 1] ?? null };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = requestId(req);
  const startedAt = new Date().toISOString();
  res.setHeader("X-Request-Id", id);

  const meta = {
    username: process.env.CHESSCOM_USERNAME ?? null,
    startedAt,
    completedAt: null as string | null,
    fetched: 0,
    normalized: 0,
    skipped: 0,
    newGamesFound: 0,
    updatesFound: 0,
    unchangedGames: 0,
    firstGameDate: null as string | null,
    lastGameDate: null as string | null,
    previousLatestGameDate: null as string | null,
    latestGameDate: null as string | null,
    cooldown: { enabled: COOLDOWN_ENABLED, applied: false },
    rateLimit: { enabled: RATE_LIMIT_ENABLED, applied: false },
    errors: [] as Array<{ stage: string; code: string; message: string }>
  };

  function respond(status: number, ok: boolean, outcome: string) {
    meta.completedAt = new Date().toISOString();
    return res.status(status).json({ ok, outcome, requestId: id, meta });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    meta.errors.push({ stage: "request", code: "METHOD_NOT_ALLOWED", message: "Use POST to trigger an incremental import." });
    return respond(405, false, "rejected");
  }

  const username = process.env.CHESSCOM_USERNAME?.trim();
  if (!username) {
    meta.errors.push({ stage: "configuration", code: "CHESSCOM_USERNAME_MISSING", message: "Chess.com username is not configured." });
    return respond(503, false, "configuration_error");
  }

  let stage = "storage_read";
  try {
    const existing = await listGames();
    meta.previousLatestGameDate = latestDate(existing);
    meta.latestGameDate = meta.previousLatestGameDate;

    stage = "chesscom_fetch";
    const since = meta.previousLatestGameDate
      ? new Date(meta.previousLatestGameDate + "T00:00:00.000Z")
      : undefined;
    const imported = await chessComImporter.fetchGames(username, since);
    meta.fetched = imported.length;

    stage = "normalization";
    const normalized: Game[] = [];
    for (const candidate of imported) {
      const result = normalizeImportedGame(candidate);
      if (!result.ok) {
        meta.skipped += 1;
        continue;
      }
      if (meta.previousLatestGameDate && result.game.date && validDate(result.game.date)
        && result.game.date < meta.previousLatestGameDate) {
        continue;
      }
      normalized.push(result.game);
    }
    meta.normalized = normalized.length;
    if (meta.skipped > 0) {
      meta.errors.push({ stage: "normalization", code: "GAMES_SKIPPED", message: `${meta.skipped} imported game(s) failed validation and were skipped.` });
    }
    const range = dateRange(normalized);
    meta.firstGameDate = range.first;
    meta.lastGameDate = range.last;

    stage = "blob_write";
    const saved = await saveGamesWithStats(normalized);
    meta.newGamesFound = saved.newGames;
    meta.updatesFound = saved.updatedGames;
    meta.unchangedGames = saved.unchangedGames;

    const allGames = saved.newGames + saved.updatedGames > 0
      ? await listGames()
      : existing;
    meta.latestGameDate = latestDate(allGames);

    console.info(JSON.stringify({
      level: "info",
      operation: "games.fetch_latest.complete",
      requestId: id,
      username,
      fetched: meta.fetched,
      normalized: meta.normalized,
      skipped: meta.skipped,
      newGamesFound: meta.newGamesFound,
      updatesFound: meta.updatesFound
    }));
    return respond(200, true, saved.newGames + saved.updatedGames > 0 ? "updated" : "no_changes");
  } catch (error) {
    const errorType = error instanceof Error ? error.name : "UnknownError";
    meta.errors.push({
      stage,
      code: stage === "storage_read" ? "STORAGE_READ_FAILED" : stage === "chesscom_fetch" ? "CHESSCOM_FETCH_FAILED" : stage === "blob_write" ? "STORAGE_WRITE_FAILED" : "FETCH_LATEST_FAILED",
      message: stage === "chesscom_fetch" ? "Chess.com games could not be fetched." : stage === "blob_write" ? "Imported games could not be saved." : "The latest-games operation failed."
    });
    console.error(JSON.stringify({
      level: "error",
      operation: "games.fetch_latest",
      requestId: id,
      stage,
      errorType
    }));
    return respond(stage === "storage_read" || stage === "blob_write" ? 503 : 502, false, "failed");
  }
}
