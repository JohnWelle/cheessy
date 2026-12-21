import { Chess } from "chess.js";
import { GameSchema } from "../../src/schemas/game.js";
import type { Game } from "../../src/types.js";
import type { ImportedGame } from "../importers/types.js";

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
    return pgnDate[1] + "-" + pgnDate[2] + "-" + pgnDate[3];
  }
  if (trimmed === "????.??.??" || /\?/.test(trimmed)) return "";
  return trimmed;
}

/** Converts a validated importer record into Cheessy's canonical game model. */
export function normalizeImportedGame(imported: ImportedGame): NormalizeGameResult {
  if (!imported.id.trim()) return { ok: false, reason: "Game is missing a stable ID." };
  if (!imported.pgn.trim()) return { ok: false, reason: "Game is missing PGN data." };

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

  const pgnResult = headers.Result;
  const result = pgnResult && RESULTS.has(pgnResult)
    ? pgnResult
    : RESULTS.has(imported.result) ? imported.result : "*";

  const pgnDate = headers.Date === "????.??.??" ? undefined : headers.Date;
  const date = normalizeDate(valueOr(pgnDate, imported.date));
  const eco = valueOr(headers.ECO, imported.eco);
  const opening = valueOr(headers.Opening, imported.opening);
  const timeControl = valueOr(headers.TimeControl, imported.timeControl);

  const game = GameSchema.safeParse({
    id: imported.id,
    ...(imported.sourceGameId ? { sourceGameId: imported.sourceGameId } : {}),
    source: imported.source,
    date,
    white,
    black,
    result,
    opening,
    eco,
    timeControl,
    pgn: imported.pgn
  });
  if (!game.success) {
    return { ok: false, reason: "Imported game does not match the internal game format." };
  }

  return { ok: true, game: game.data };
}
