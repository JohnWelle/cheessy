import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, put } from "@vercel/blob";
import type { Game } from "../../src/types.js";
import { GameStorageError, getGame, listGames, saveGames, saveGamesWithStats } from "./store.js";

vi.mock("@vercel/blob", () => ({
  get: vi.fn(),
  put: vi.fn()
}));

const sampleGame: Game = {
  id: "chesscom-game-1",
  source: "chesscom",
  date: "2026-12-18",
  white: "PlayerOne",
  black: "PlayerTwo",
  result: "1-0",
  opening: "Sicilian Defense",
  eco: "B22",
  timeControl: "600+5",
  pgn: '[White "PlayerOne"]\n[Black "PlayerTwo"]\n\n1. e4 c5 1-0'
};

let stored: string | null;
let etag: string;

function response(body: string) {
  return {
    statusCode: 200,
    stream: new Blob([body]).stream(),
    blob: { etag }
  } as unknown as Awaited<ReturnType<typeof get>>;
}

beforeEach(() => {
  vi.clearAllMocks();
  stored = null;
  etag = '"v1"';

  vi.mocked(get).mockImplementation(async () => {
    return stored === null ? null : response(stored);
  });

  vi.mocked(put).mockImplementation(async (_pathname, body, options) => {
    if (options.ifMatch && options.ifMatch !== etag) {
      throw new Error("Precondition failed");
    }
    stored = typeof body === "string" ? body : String(body);
    etag = '"v2"';
    return {} as unknown as Awaited<ReturnType<typeof put>>;
  });
});

describe("game storage", () => {
  it("treats a missing Blob object as an empty store", async () => {
    await expect(listGames()).resolves.toEqual([]);
    await expect(getGame("missing")).resolves.toBeNull();
  });

  it("stores canonical games and reads them back", async () => {
    await expect(saveGames([sampleGame])).resolves.toBe(1);
    await expect(listGames()).resolves.toEqual([sampleGame]);
    await expect(getGame(sampleGame.id)).resolves.toEqual(sampleGame);
    expect(put).toHaveBeenCalledWith(
      "games.json",
      JSON.stringify([sampleGame]),
      expect.objectContaining({ access: "public", contentType: "application/json" })
    );
  });

  it("upserts by stable ID without creating duplicate records", async () => {
    await saveGames([sampleGame]);
    await saveGames([sampleGame]);
    await expect(listGames()).resolves.toEqual([sampleGame]);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("rejects conflicting duplicate IDs in one import", async () => {
    const conflicting = { ...sampleGame, pgn: sampleGame.pgn + "\n" };
    await expect(saveGames([sampleGame, conflicting])).rejects.toBeInstanceOf(GameStorageError);
    expect(put).not.toHaveBeenCalled();
  });

  it("does not overwrite a corrupt stored file", async () => {
    stored = "{not valid JSON";
    await expect(saveGames([sampleGame])).rejects.toThrow("invalid JSON");
    expect(put).not.toHaveBeenCalled();
  });

  it("does not expose malformed stored records as games", async () => {
    stored = JSON.stringify([{ id: "broken" }]);
    await expect(listGames()).rejects.toThrow("game schema");
  });

  it("rejects duplicate IDs already present in storage", async () => {
    stored = JSON.stringify([sampleGame, sampleGame]);
    await expect(listGames()).rejects.toThrow("duplicate game IDs");
  });

  it("adds new games while preserving existing records", async () => {
    const second = { ...sampleGame, id: "chesscom-game-2", result: "0-1" as const };
    await saveGames([sampleGame]);
    await saveGames([second]);
    await expect(listGames()).resolves.toEqual([sampleGame, second]);
  });

  it("reports new, updated and unchanged games separately", async () => {
    const second = { ...sampleGame, id: "chesscom-game-2" };
    const changedSecond = { ...second, result: "0-1" as const };
    const third = { ...sampleGame, id: "chesscom-game-3" };
    await saveGames([sampleGame, second]);
    await expect(saveGamesWithStats([sampleGame, changedSecond, third])).resolves.toEqual({
      newGames: 1,
      updatedGames: 1,
      unchangedGames: 1
    });
  });
});