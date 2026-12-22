import { get, put } from "@vercel/blob";
import { z } from "zod";
import { GameSchema } from "../../src/schemas/game.js";
import type { Game } from "../../src/types.js";

const GAMES_PATH = "games.json";
const StoredGamesSchema = z.array(GameSchema);

export class GameStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameStorageError";
  }
}

export interface GameSaveStats {
  newGames: number;
  updatedGames: number;
  unchangedGames: number;
}

async function readStoredGames(): Promise<{ games: Game[]; etag?: string }> {
  const blob = await get(GAMES_PATH, { access: "public", useCache: false });
  if (!blob) return { games: [] };
  if (blob.statusCode !== 200 || !blob.stream) {
    throw new GameStorageError("The stored game file could not be read.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(await new Response(blob.stream).text());
  } catch {
    throw new GameStorageError("The stored game file contains invalid JSON.");
  }

  const parsed = StoredGamesSchema.safeParse(payload);
  if (!parsed.success) {
    throw new GameStorageError("The stored game file does not match the game schema.");
  }

  const ids = new Set<string>();
  for (const game of parsed.data) {
    if (ids.has(game.id)) {
      throw new GameStorageError("The stored game file contains duplicate game IDs.");
    }
    ids.add(game.id);
  }

  return { games: parsed.data, etag: blob.blob.etag };
}

/** Returns all canonical games from the public Blob-backed JSON file. */
export async function listGames(): Promise<Game[]> {
  const { games } = await readStoredGames();
  return games;
}

/** Returns one game by its stable source ID. */
export async function getGame(id: string): Promise<Game | null> {
  if (!id.trim()) return null;
  const { games } = await readStoredGames();
  return games.find(game => game.id === id) ?? null;
}

/** Returns one canonical game by its Chess.com source game ID. */
export async function getGameBySourceGameId(sourceGameId: string): Promise<Game | null> {
  if (!sourceGameId.trim()) return null;
  const { games } = await readStoredGames();
  return games.find(game => game.sourceGameId === sourceGameId) ?? null;
}

/** Upserts canonical games and reports inserts, updates and unchanged records. */
export async function saveGamesWithStats(input: Game[]): Promise<GameSaveStats> {
  const incoming = StoredGamesSchema.safeParse(input);
  if (!incoming.success) {
    throw new GameStorageError("Refusing to store games that do not match the game schema.");
  }

  const uniqueIncoming = new Map<string, Game>();
  for (const game of incoming.data) {
    const duplicate = uniqueIncoming.get(game.id);
    if (duplicate && JSON.stringify(duplicate) !== JSON.stringify(game)) {
      throw new GameStorageError("The import contains conflicting records with the same game ID.");
    }
    uniqueIncoming.set(game.id, game);
  }

  if (uniqueIncoming.size === 0) {
    return { newGames: 0, updatedGames: 0, unchangedGames: 0 };
  }

  const stored = await readStoredGames();
  const merged = new Map(stored.games.map(game => [game.id, game]));
  let newGames = 0;
  let updatedGames = 0;
  let unchangedGames = 0;

  for (const [id, game] of uniqueIncoming) {
    const previous = merged.get(id);
    if (!previous) {
      newGames += 1;
      merged.set(id, game);
    } else if (JSON.stringify(previous) !== JSON.stringify(game)) {
      updatedGames += 1;
      merged.set(id, game);
    } else {
      unchangedGames += 1;
    }
  }

  if (newGames + updatedGames > 0) {
    await put(GAMES_PATH, JSON.stringify([...merged.values()]), {
      access: "public",
      contentType: "application/json",
      allowOverwrite: true,
      ...(stored.etag ? { ifMatch: stored.etag } : {})
    });
  }

  return { newGames, updatedGames, unchangedGames };
}

/** Backwards-compatible count of unique incoming records. */
export async function saveGames(input: Game[]): Promise<number> {
  const stats = await saveGamesWithStats(input);
  return stats.newGames + stats.updatedGames + stats.unchangedGames;
}

export async function getAnnotations(_gameId: string) {
  throw new Error("Annotation storage is not implemented.");
}

export async function putAnnotations(_gameId: string, _annotations: unknown) {
  throw new Error("Annotation storage is not implemented.");
}
