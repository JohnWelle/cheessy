import { describe, expect, it } from "vitest";
import type { ImportedGame } from "../importers/types";
import { normalizeImportedGame } from "./game";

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
  pgn: `[Event "Live Chess"]
[Date "2026.12.18"]
[White "Bagge6969"]
[Black "Opponent"]
[Result "1-0"]
[ECO "B22"]
[Opening "Sicilian Defense"]
[TimeControl "600+5"]

1. e4 c5 2. Nf3 d6 1-0`
};

describe("normalizeImportedGame", () => {
  it("maps a valid PGN and identifies the importing player's colour", () => {
    const result = normalizeImportedGame(baseGame, "bagge6969");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.game).toMatchObject({
      id: "chesscom-game-1",
      date: "2026-12-18",
      white: "Bagge6969",
      black: "Opponent",
      result: "1-0",
      myColor: "white",
      eco: "B22",
      opening: "Sicilian Defense",
      timeControl: "600+5"
    });
    expect(result.game.pgn).toBe(baseGame.pgn);
  });

  it("uses available imported metadata when optional PGN headers are absent", () => {
    const game = {
      ...baseGame,
      date: "2026.12.18",
      eco: "D00",
      opening: "Queen's Pawn Game",
      timeControl: "600+5",
      pgn: `[White "Bagge6969"]
[Black "Opponent"]

1. d4 d5 1/2-1/2`
    };
    const result = normalizeImportedGame(game, "Opponent");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.game).toMatchObject({
      date: "2026-12-18",
      eco: "D00",
      opening: "Queen's Pawn Game",
      timeControl: "600+5",
      result: "1/2-1/2",
      myColor: "black"
    });
  });

  it("rejects malformed PGN with a useful reason", () => {
    const result = normalizeImportedGame(
      { ...baseGame, pgn: `[White "Bagge6969"]\n[Black "Opponent"]\n\n1. e5` },
      "Bagge6969"
    );

    expect(result).toEqual({
      ok: false,
      reason: "PGN could not be parsed as a legal game."
    });
  });

  it("rejects games when the importing account is not one of the players", () => {
    const result = normalizeImportedGame(baseGame, "someone-else");

    expect(result).toEqual({
      ok: false,
      reason: "The importing username does not match either player."
    });
  });

  it("rejects a PGN with no moves", () => {
    const result = normalizeImportedGame(
      { ...baseGame, pgn: `[White "Bagge6969"]\n[Black "Opponent"]` },
      "Bagge6969"
    );

    expect(result).toEqual({ ok: false, reason: "PGN contains no moves." });
  });
});
