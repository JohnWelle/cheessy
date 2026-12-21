import type { VercelRequest, VercelResponse } from "@vercel/node";
import { Chess } from "chess.js";
import { tcnToPgn } from "chess-tcn";
import { normalizeImportedGame } from "../../server/transformers/game.js";
import { getGame, getGameBySourceGameId, saveGamesWithStats } from "../../server/services/store.js";
import type { ImportedGame } from "../../server/importers/types.js";

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);
const stringValue = (value: unknown): string => typeof value === "string" ? value : "";
const numberValue = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

function escapeHeader(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replace(/[\r\n]/g, " ");
}

function makePgn(headers: Record<string, string>, moveText: string, result: string): string {
  const values = { Event: "Chess.com Live Chess", ...headers, Result: result };
  const headerText = Object.entries(values)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `[${key} "${escapeHeader(value)}"]`)
    .join("\n");
  return headerText + "\n\n" + moveText.trim() + (moveText.trim() ? " " : "") + result;
}

function readGame(payload: unknown): JsonObject | null {
  if (!isObject(payload)) return null;
  const body = isObject(payload.body) ? payload.body : payload;
  return isObject(body.game) ? body.game : null;
}

function headersFrom(game: JsonObject): Record<string, string> {
  const raw = isObject(game.pgnHeaders) ? game.pgnHeaders
    : isObject(game.pgnheader) ? game.pgnheader : {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" && value.trim()) result[key] = value.trim();
  }
  return result;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  const type = req.query.type === "daily" ? "daily" : "live";
  if (!/^\d{6,20}$/.test(id)) return res.status(400).json({ error: "A valid Chess.com game URL is required." });

  const requestId = crypto.randomUUID();
  const requestStartedAt = Date.now();
  const observedAt = () => new Date().toISOString();
  try {
    const upstream = await fetch(`https://www.chess.com/callback/${type}/game/${id}`, {
      headers: { Accept: "application/json", "User-Agent": "Cheessy/0.1.0" },
      signal: AbortSignal.timeout(10000)
    });
    const upstreamDurationMs = Date.now() - requestStartedAt;
    if (!upstream.ok) {
      return res.status(upstream.status === 404 ? 404 : 502).json({
        error: upstream.status === 404 ? "Chess.com game was not found or is unavailable yet." : "Chess.com could not provide this game right now.",
        diagnostics: { observedAt: observedAt(), upstreamStatus: upstream.status, upstreamDurationMs },
        requestId
      });
    }

    let payload: unknown;
    try { payload = await upstream.json(); }
    catch { return res.status(502).json({ error: "Chess.com returned an unreadable game response.", requestId }); }

    const game = readGame(payload);
    if (!game) return res.status(502).json({ error: "Chess.com returned an unexpected game response.", requestId });

    const headers = headersFrom(game);
    const finished = game.isFinished === true || (numberValue(game.endTime) !== null && numberValue(game.endTime)! > 0);
    const gameUuid = stringValue(game.uuid);
    const stableId = gameUuid ? `chesscom-${gameUuid}` : `chesscom-live-${id}`;

    // The canonical library contains completed games only. If this game is
    // already there, use its trusted PGN for the Observer and never rewrite it
    // from a callback snapshot (which may differ or be malformed).
    if (finished) {
      const existing = await getGame(stableId) ?? await getGameBySourceGameId(id);
      if (existing) {
        const storedChess = new Chess();
        storedChess.loadPgn(existing.pgn);
        const storedMoves = storedChess.history();
        const storedHeaders = {
          ...headers,
          White: headers.White || existing.white,
          Black: headers.Black || existing.black,
          Result: headers.Result || existing.result,
          Date: headers.Date || existing.date,
          ECO: headers.ECO || existing.eco,
          Opening: headers.Opening || existing.opening,
          TimeControl: headers.TimeControl || existing.timeControl
        };
        res.setHeader("Cache-Control", "no-store");
        return res.status(200).json({
          gameId: id,
          gameType: type,
          finished: true,
          plyCount: storedMoves.length,
          moveCount: storedMoves.length,
          currentFen: storedChess.fen(),
          pgn: existing.pgn,
          headers: storedHeaders,
          lastMove: storedMoves.at(-1) ?? null,
          saved: null,
          saveStatus: "already_present",
          saveError: null,
          source: "canonical-library"
        });
      }
    }

    const moveList = stringValue(game.moveList);
    const upstreamPgn = stringValue(game.pgn).trim();
    if (!upstreamPgn && !moveList) return res.status(502).json({ error: "No game moves are available yet.", requestId });

    let chess: Chess;
    let pgn: string;
    let parserStage: "tcn_decode" | "pgn_parse" = "tcn_decode";
    const debugParser: Record<string, unknown> = {
      inputSource: upstreamPgn ? "chess.com-pgn" : "tcn-moveList",
      initialFen: headers.FEN || null,
      moveListLength: moveList.length,
      moveListPrefix: moveList.slice(0, 120),
      upstreamPgnLength: upstreamPgn.length,
      upstreamPgnPrefix: upstreamPgn.slice(0, 500)
    };
    try {
      chess = new Chess();
      if (upstreamPgn) {
        // Prefer Chess.com's own PGN whenever the callback provides it.
        parserStage = "pgn_parse";
        chess.loadPgn(upstreamPgn);
        pgn = chess.pgn({ maxWidth: 0 });
      } else {
        // Some callback responses expose only the compact TCN move list.
        const moveText = tcnToPgn(moveList);
        debugParser.decodedMoveTextLength = moveText.length;
        debugParser.decodedMoveText = moveText;
        // TCN converters may emit zeroes for castling, while PGN SAN requires letter O.
        const normalizedMoveText = moveText
          .replace(/\b0-0-0\b/gi, "O-O-O")
          .replace(/\b0-0\b/gi, "O-O");
        debugParser.normalizedMoveText = normalizedMoveText;
        pgn = makePgn(headers, normalizedMoveText, headers.Result || "*");
        debugParser.generatedPgn = pgn;
        parserStage = "pgn_parse";
        chess.loadPgn(pgn);
      }
    } catch (error) {
      const serialized = JSON.stringify(payload, null, 2);
      const maxDebugLength = 20000;
      return res.status(422).json({
        error: "The current move list could not be reconstructed as a legal standard chess game.",
        parserError: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        parserStage,
        diagnostics: {
          observedAt: observedAt(),
          upstreamStatus: upstream.status,
          upstreamDurationMs,
          gameStartTime: numberValue(game.startTime),
          gameEndTime: numberValue(game.endTime),
          lastMoveTime: numberValue(game.lastMoveTime) ?? numberValue(game.lastMoveTimestamp),
          isLiveGame: game.isLiveGame === true,
          isFinished: finished,
          plyCount: numberValue(game.plyCount),
          moveListLength: moveList.length
        },
        debugPayload: serialized.slice(0, maxDebugLength),
        debugPayloadTruncated: serialized.length > maxDebugLength,
        debugParser,
        requestId
      });
    }

    const currentFen = chess.fen();
    const moves = chess.history();
    let saved: { newGames: number; updatedGames: number; unchangedGames: number } | null = null;
    let saveStatus: "not_completed" | "saved" | "normalization_failed" = "not_completed";
    let saveError: string | null = null;

    if (finished) {
      const result = headers.Result || "*";
      const imported: ImportedGame = {
        id: stableId,
        sourceGameId: id,
        source: "chesscom",
        date: headers.Date || "",
        white: headers.White || "",
        black: headers.Black || "",
        result,
        eco: headers.ECO || "",
        opening: headers.Opening || "",
        timeControl: headers.TimeControl || "",
        pgn
      };
      const normalized = normalizeImportedGame(imported);
      if (normalized.ok) {
        saved = await saveGamesWithStats([normalized.game]);
        saveStatus = "saved";
      } else {
        saveStatus = "normalization_failed";
        saveError = normalized.reason;
      }
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      gameId: id,
      gameType: type,
      finished,
      plyCount: numberValue(game.plyCount) ?? moves.length,
      moveCount: moves.length,
      currentFen,
      pgn,
      headers,
      lastMove: moves.at(-1) ?? null,
      saved,
      saveStatus,
      saveError,
      diagnostics: {
        observedAt: observedAt(),
        upstreamStatus: upstream.status,
        upstreamDurationMs,
        gameStartTime: numberValue(game.startTime),
        gameEndTime: numberValue(game.endTime),
        lastMoveTime: numberValue(game.lastMoveTime) ?? numberValue(game.lastMoveTimestamp),
        isLiveGame: game.isLiveGame === true,
        isFinished: finished,
        plyCount: numberValue(game.plyCount),
        moveListLength: moveList.length
      },
      source: "chesscom-callback"
    });
  } catch (error) {
    console.error(JSON.stringify({
      level: "error",
      operation: "live.observe",
      requestId,
      errorType: error instanceof Error ? error.name : "UnknownError"
    }));
    return res.status(502).json({ error: "The live game could not be retrieved. It may be temporarily unavailable.", requestId });
  }
}
