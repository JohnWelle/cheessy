import { Chess } from "chess.js";
import type { Game } from "../../src/types";
import type { ImportedGame } from "../importers/types";

export type NormalizeGameResult =
  | { ok: true; game: Game }
  | { ok: false; reason: string };

const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);

function valueOr(value: string | null | undefined, fallback: string): string {
  const valueTrimmed = value?.trim();
  return valueTrimmed || fallback;
}

function normalizeDate(value: string): string {
  const trimmed = value.trim();
  const pgnDate = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(trimmed);
  if (pgnDate && !pgnDate.slice(1).some(part => part === "00" || part === "??")) {
    return `${pgnDate[1]}-${pgnDate[2]}-${pgnDate[3]}`;
  }
  return trimmed === "????.??.??" ? "" : trimmed;
}

/**
 * Converts a validated importer record into the UI's Game model.
 * The importing account is required because Game.myColor is user-relative.
 *
 * This function deliberately does not validate upstream JSON; that belongs
 * at the importer boundary. It does validate the PGN before accepting a game.
 */
export function normalizeImportedGame(
  imported: ImportedGame,
  username: string
): NormalizeGameResult {
  if (!imported.id.trim()) return { ok: false, reason: "Game is missing a stable ID." };
  if (!imported.pgn.trim()) return { ok: false, reason: "Game is missing PGN data." };
  if (!username.trim()) return { ok: false, reason: "Chess.com username is required to determine the player's colour." };

  const chess = new Chess();
  try {
    chess.loadPgn(imported.pgn);
  } catch {
    return { ok: false, reason: "PGN could not be parsed as a legal game." };
  }

  if (chess.history().length === 0) {
    return { ok: false, reason: "PGN contains no moves." };
  }

  const headers = chess.header();
  const white = valueOr(headers.White, imported.white);
  const black = valueOr(headers.Black, imported.black);
  if (!white.trim() || !black.trim()) {
    return { ok: false, reason: "PGN is missing one or both player names." };
  }

  const account = username.trim().toLocaleLowerCase();
  const isWhite = white.trim().toLocaleLowerCase() === account;
  const isBlack = black.trim().toLocaleLowerCase() === account;
  if (isWhite === isBlack) {
    return {
      ok: false,
      reason: isWhite
        ? "The importing username matches both players; player colour is ambiguous."
        : "The importing username does not match either player."
    };
  }

  const pgnResult = headers.Result;
  const result = pgnResult && RESULTS.has(pgnResult)
    ? pgnResult
    : RESULTS.has(imported.result) ? imported.result : "*";

  const pgnDate = headers.Date === "????.??.??" ? undefined : headers.Date;
  const date = normalizeDate(valueOr(pgnDate, imported.date));
  const eco = valueOr(headers.ECO, imported.eco);
  const opening = valueOr(headers.Opening, imported.opening);
  const timeControl = valueOr(headers.TimeControl, imported.timeControl);

  return {
    ok: true,
    game: {
      id: imported.id,
      source: imported.source,
      date,
      white,
      black,
      result,
      myColor: isWhite ? "white" : "black",
      opening,
      eco,
      timeControl,
      pgn: imported.pgn
    }
  };
}
