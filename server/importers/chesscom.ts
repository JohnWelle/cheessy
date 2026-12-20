import { createHash } from "node:crypto";
import type { GameImporter, ImportedGame } from "./types";
import {
  ChessComApiGameSchema,
  ChessComArchiveIndexSchema,
  ChessComMonthlyArchiveSchema
} from "./chesscom.schema";

export class ChessComImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChessComImportError";
  }
}

function pgnHeader(pgn: string, name: string): string {
  return pgn.match(new RegExp(\`^\\\\[\${name} "([^"]*)"\\\\]$\`, "im"))?.[1] ?? "";
}

function archiveMonth(url: string): string | null {
  const match = /\/(\d{4})\/(\d{2})\/?$/.exec(new URL(url).pathname);
  return match ? \`\${match[1]}/\${match[2]}\` : null;
}

function stableGameId(game: { uuid?: string; url?: string; pgn: string }): string {
  if (game.uuid) return \`chesscom-\${game.uuid}\`;
  const fingerprint = createHash("sha256")
    .update(\`\${game.url ?? ""}\\n\${game.pgn}\`)
    .digest("hex")
    .slice(0, 32);
  return \`chesscom-derived-\${fingerprint}\`;
}

function toImportedGame(value: unknown): ImportedGame | null {
  const parsed = ChessComApiGameSchema.safeParse(value);
  if (!parsed.success) return null;

  const game = parsed.data;
  const pgn = game.pgn?.trim();
  if (!pgn) return null;

  const white = game.white?.username?.trim() || pgnHeader(pgn, "White");
  const black = game.black?.username?.trim() || pgnHeader(pgn, "Black");
  const pgnDate = pgnHeader(pgn, "Date");
  const hasCompletePgnDate = /^\d{4}\.\d{2}\.\d{2}$/.test(pgnDate)
    && !pgnDate.split(".").some(part => part === "00" || part === "??");
  const date = hasCompletePgnDate
    ? pgnDate
    : game.end_time
      ? new Date(game.end_time * 1000).toISOString().slice(0, 10).replaceAll("-", ".")
      : "";

  return {
    id: stableGameId({ uuid: game.uuid, url: game.url, pgn }),
    source: "chesscom",
    date,
    white,
    black,
    result: pgnHeader(pgn, "Result") || "*",
    eco: pgnHeader(pgn, "ECO"),
    opening: pgnHeader(pgn, "Opening"),
    timeControl: pgnHeader(pgn, "TimeControl") || game.time_control || "",
    pgn
  };
}

export const chessComImporter: GameImporter = {
  source: "chesscom",
  async fetchGames(username, since) {
    const indexUrl = \`https://api.chess.com/pub/player/\${encodeURIComponent(username.toLowerCase())}/games/archives\`;
    const indexResponse = await fetch(indexUrl, {
      headers: { "User-Agent": "CHEESSY personal chess library" }
    });
    if (!indexResponse.ok) {
      throw new ChessComImportError(\`Chess.com archive index request failed (\${indexResponse.status}).\`);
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
      ? \`\${since.getUTCFullYear()}/\${String(since.getUTCMonth() + 1).padStart(2, "0")}\`
      : null;
    const archives = index.data.archives.filter(url => {
      const month = archiveMonth(url);
      return month !== null && (!minMonth || month >= minMonth);
    });

    const imported: ImportedGame[] = [];
    for (const url of archives) {
      const response = await fetch(url, {
        headers: { "User-Agent": "CHEESSY personal chess library" }
      });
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
