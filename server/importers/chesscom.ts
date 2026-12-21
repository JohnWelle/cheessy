import { createHash } from "node:crypto";
import type { GameImporter, ImportedGame } from "./types.js";
import {
  ChessComApiGameSchema,
  ChessComArchiveIndexSchema,
  ChessComMonthlyArchiveSchema
} from "./chesscom.schema.js";

export class ChessComImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChessComImportError";
  }
}

const CHESS_COM_HEADERS = {
  "User-Agent": "Cheessy/0.1.0 (contact: long.john.schlong@dong.bong)",
  Accept: "application/json"
};

function pgnHeader(pgn: string, name: string): string {
  return pgn.match(new RegExp("^\\[" + name + ' "([^"]*)"\\]$', "im"))?.[1] ?? "";
}

function archiveMonth(url: string): string | null {
  const match = /\/(\d{4})\/(\d{2})\/?$/.exec(new URL(url).pathname);
  return match ? match[1] + "/" + match[2] : null;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function playerUsername(value: unknown): string {
  if (!value || typeof value !== "object" || !("username" in value)) return "";
  return optionalString(value.username) ?? "";
}


function sourceGameIdFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  let parsedUrl: URL;
  try { parsedUrl = new URL(url); } catch { return undefined; }
  if (parsedUrl.hostname !== "www.chess.com" && parsedUrl.hostname !== "chess.com") return undefined;
  const segments = parsedUrl.pathname.split("/").filter(Boolean);
  const gameIndex = segments.findIndex((part, index) =>
    part === "game" && (segments[index + 1] === "live" || segments[index + 1] === "daily")
  );
  const id = gameIndex >= 0 ? segments[gameIndex + 2] : undefined;
  return id && /^\d+$/.test(id) ? id : undefined;
}

function stableGameId(game: { uuid?: string; url?: string; pgn: string }): string {
  if (game.uuid) return "chesscom-" + game.uuid;
  const fingerprint = createHash("sha256")
    .update((game.url ?? "") + "\n" + game.pgn)
    .digest("hex")
    .slice(0, 32);
  return "chesscom-derived-" + fingerprint;
}

function toImportedGame(value: unknown): ImportedGame | null {
  const parsed = ChessComApiGameSchema.safeParse(value);
  if (!parsed.success) return null;

  const game = parsed.data;
  const pgn = game.pgn?.trim();
  if (!pgn) return null;

  const url = optionalString(game.url);
  const uuid = optionalString(game.uuid);
  const sourceGameId = sourceGameIdFromUrl(url);
  const white = playerUsername(game.white) || pgnHeader(pgn, "White");
  const black = playerUsername(game.black) || pgnHeader(pgn, "Black");
  const pgnDate = pgnHeader(pgn, "Date");
  const hasCompletePgnDate = /^\d{4}\.\d{2}\.\d{2}$/.test(pgnDate)
    && !pgnDate.split(".").some(part => part === "00" || part === "??");
  const endTime = typeof game.end_time === "number"
    && Number.isInteger(game.end_time)
    && game.end_time >= 0
    ? game.end_time
    : undefined;
  const date = hasCompletePgnDate
    ? pgnDate
    : endTime
      ? new Date(endTime * 1000).toISOString().slice(0, 10).replaceAll("-", ".")
      : "";
  const timeControl = optionalString(game.time_control);

  return {
    id: stableGameId({ uuid, url, pgn }),
    sourceGameId,
    source: "chesscom",
    date,
    white,
    black,
    result: pgnHeader(pgn, "Result") || "*",
    eco: pgnHeader(pgn, "ECO"),
    opening: pgnHeader(pgn, "Opening"),
    timeControl: pgnHeader(pgn, "TimeControl") || timeControl || "",
    pgn
  };
}

export const chessComImporter: GameImporter = {
  source: "chesscom",
  async fetchGames(username, since) {
    const indexUrl = "https://api.chess.com/pub/player/"
      + encodeURIComponent(username.toLowerCase()) + "/games/archives";
    const indexResponse = await fetch(indexUrl, { headers: CHESS_COM_HEADERS });
    if (!indexResponse.ok) {
      throw new ChessComImportError("Chess.com archive index request failed (" + indexResponse.status + ").");
    }

    let indexPayload: unknown;
    try {
      indexPayload = await indexResponse.json();
    } catch {
      throw new ChessComImportError("Chess.com returned invalid JSON for the archive index.");
    }
    const index = ChessComArchiveIndexSchema.safeParse(indexPayload);
    if (!index.success) {
      throw new ChessComImportError("Chess.com returned an invalid archive index.");
    }

    const minMonth = since
      ? since.getUTCFullYear() + "/" + String(since.getUTCMonth() + 1).padStart(2, "0")
      : null;
    const archives = index.data.archives.filter(url => {
      const month = archiveMonth(url);
      return month !== null && (!minMonth || month >= minMonth);
    });

    const imported: ImportedGame[] = [];
    for (const url of archives) {
      const response = await fetch(url, { headers: CHESS_COM_HEADERS });
      if (!response.ok) {
        console.warn(JSON.stringify({
          level: "warn",
          operation: "chesscom.archive",
          status: response.status,
          archiveMonth: archiveMonth(url)
        }));
        continue;
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new ChessComImportError("Chess.com returned invalid JSON for a monthly archive.");
      }
      const archive = ChessComMonthlyArchiveSchema.safeParse(payload);
      if (!archive.success) {
        throw new ChessComImportError("Chess.com returned an invalid monthly archive.");
      }

      archive.data.games.forEach((candidate, indexInArchive) => {
        const game = toImportedGame(candidate);
        if (!game) {
          console.warn(JSON.stringify({
            level: "warn",
            operation: "chesscom.game.skip",
            reason: "invalid_or_missing_pgn",
            archiveMonth: archiveMonth(url),
            gameIndex: indexInArchive
          }));
          return;
        }
        imported.push(game);
      });
    }

    return imported;
  }
};
