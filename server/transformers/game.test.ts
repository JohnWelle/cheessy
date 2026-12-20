import { describe, expect, it } from "vitest";
import type { ImportedGame } from "../importers/types";
import { normalizeImportedGame } from "./game";

const pgn = [
  '[Event "Live Chess"]',
  '[Date "2026.12.18"]',
  '[White "Bagge6969"]',
  '[Black "Opponent"]',
  '[Result "1-0"]',
  '[ECO "B22"]',
  '[Opening "Sicilian Defense"]',
  '[TimeControl "600+5"]',
  "",
  "1. e4 c5 2. Nf3 d6 1-0"
].join("\n");

const baseGame: ImportedGame = {
  id: "chesscom-game-1",
  source: "chesscom",
  date: "2026.12.18",
  white: "Bagge6969",
  black: "Opponent",
  result: "1-0",
  eco: "B22",
  opening: "Sicilian Defense",
  timeControl: "600+5",
  pgn
};

describe("normalizeImportedGame", () => {
  it("maps a valid PGN without embedding viewer-specific data", () => {
    const result = normalizeImportedGame(baseGame);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.game).toMatchObject({
      id: "chesscom-game-1",
      date: "2026-12-18",
      white: "Bagge6969",
      black: "Opponent",
      result: "1-0",
      eco: "B22",
      opening: "Sicilian Defense",
      timeControl: "600+5"
    });
    expect(result.game).not.toHaveProperty("myColor");
    expect(result.game.pgn).toBe(baseGame.pgn);
  });

  it("uses imported metadata when optional PGN headers are absent", () => {
    const game = {
      ...baseGame,
      date: "2026.12.18",
      eco: "D00",
      opening: "Queen's Pawn Game",
      timeControl: "600+5",
      pgn: ['[White "Bagge6969"]', '[Black "Opponent"]', "", "1. d4 d5 1/2-1/2"].join("\n")
    };
    const result = normalizeImportedGame(game);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.game).toMatchObject({
      date: "2026-12-18",
      eco: "D00",
      opening: "Queen's Pawn Game",
      timeControl: "600+5",
      result: "1/2-1/2"
    });
  });

  it("rejects malformed PGN with a useful reason", () => {
    const result = normalizeImportedGame({
      ...baseGame,
      pgn: ['[White "Bagge6969"]', '[Black "Opponent"]', "", "1. e5"].join("\n")
    });
    expect(result).toEqual({ ok: false, reason: "PGN could not be parsed as a legal game." });
  });

  it("rejects a PGN with no moves", () => {
    const result = normalizeImportedGame({
      ...baseGame,
      pgn: ['[White "Bagge6969"]', '[Black "Opponent"]'].join("\n")
    });
    expect(result).toEqual({ ok: false, reason: "PGN contains no moves." });
  });

  it("rejects records that cannot satisfy the internal game contract", () => {
    const result = normalizeImportedGame({
      ...baseGame,
      white: "",
      pgn: ['[Date "2026.12.18"]', '[Black "Opponent"]', "", "1. e4 c5 2. Nf3 d6 1-0"].join("\\n")
    });
    expect(result).toEqual({
      ok: false,
      reason: "PGN is missing one or both player names."
    });
  });
});
