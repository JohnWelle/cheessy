import { afterEach, describe, expect, it, vi } from "vitest";
import { chessComImporter, ChessComImportError } from "./chesscom";

const pgn = `[Event "Live Chess"]
[Date "2026.12.18"]
[White "PlayerOne"]
[Black "PlayerTwo"]
[Result "1-0"]
[ECO "B22"]
[Opening "Sicilian Defense"]
[TimeControl "600+5"]

1. e4 c5 2. Nf3 d6 1-0`;

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("chessComImporter", () => {
  it("validates the archive index and imports games with optional fields missing", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        archives: ["https://api.chess.com/pub/player/playerone/games/2026/12"]
      }))
      .mockResolvedValueOnce(jsonResponse({
        games: [
          { uuid: "known-id", pgn, white: { username: "PlayerOne" }, black: { username: "PlayerTwo" } },
          { url: "https://www.chess.com/game/live/12345", pgn },
          { url: 42, uuid: 123, time_control: ["unexpected"], pgn }
        ]
      }));
    vi.stubGlobal("fetch", fetchMock);

    const games = await chessComImporter.fetchGames("PlayerOne");

    expect(games).toHaveLength(3);
    expect(games[0].id).toBe("chesscom-known-id");
    expect(games[1].id).toMatch(/^chesscom-derived-[a-f0-9]{32}$/);
    expect(games[1].sourceGameId).toBe("12345");
    expect(games[1].white).toBe("PlayerOne");
    expect(games[1].black).toBe("PlayerTwo");
    expect(games[1].timeControl).toBe("600+5");
  });

  it("derives the same fallback ID for the same game when UUID is absent", async () => {
    const archiveIndex = jsonResponse({
      archives: ["https://api.chess.com/pub/player/playerone/games/2026/12"]
    });
    const monthly = jsonResponse({ games: [{ pgn, url: "https://www.chess.com/game/live/12345" }] });
    const firstFetch = vi.fn().mockResolvedValueOnce(archiveIndex).mockResolvedValueOnce(monthly);
    vi.stubGlobal("fetch", firstFetch);
    const first = await chessComImporter.fetchGames("PlayerOne");

    const secondFetch = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        archives: ["https://api.chess.com/pub/player/playerone/games/2026/12"]
      }))
      .mockResolvedValueOnce(jsonResponse({ games: [{ pgn, url: "https://www.chess.com/game/live/12345" }] }));
    vi.stubGlobal("fetch", secondFetch);
    const second = await chessComImporter.fetchGames("PlayerOne");

    expect(first[0].id).toBe(second[0].id);
  });

  it("fails clearly when the archive index does not match the API contract", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse({ archives: "not-an-array" })));

    await expect(chessComImporter.fetchGames("PlayerOne"))
      .rejects.toBeInstanceOf(ChessComImportError);
  });

  it("rejects archive URLs outside the documented Chess.com API host", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse({
      archives: ["https://attacker.example/pub/player/playerone/games/2026/12"]
    })));

    await expect(chessComImporter.fetchGames("PlayerOne"))
      .rejects.toThrow("invalid archive index");
  });

  it("skips unusable individual records without discarding valid games", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        archives: ["https://api.chess.com/pub/player/playerone/games/2026/12"]
      }))
      .mockResolvedValueOnce(jsonResponse({ games: [{ pgn: "" }, { pgn }] }));
    vi.stubGlobal("fetch", fetchMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const games = await chessComImporter.fetchGames("PlayerOne");

    expect(games).toHaveLength(1);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("rejects malformed monthly archive envelopes", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        archives: ["https://api.chess.com/pub/player/playerone/games/2026/12"]
      }))
      .mockResolvedValueOnce(jsonResponse({ games: "not-an-array" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(chessComImporter.fetchGames("PlayerOne"))
      .rejects.toThrow("invalid monthly archive");
  });
});
