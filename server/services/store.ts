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

async function readStoredGames(): Promise<{ games: Game[]; etag?: string }> {
  const blob = await get(GAMES_PATH, { access: "private", useCache: false });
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

/** Returns all canonical games from the private Blob-backed JSON file. */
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

/**
 * Upserts canonical games by stable ID. Existing data is validated before it
 * can be replaced, and conditional writes prevent overwriting a concurrent
 * update when the file already exists.
 */
export async function saveGames(input: Game[]): Promise<number> {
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

  if (uniqueIncoming.size === 0) return 0;

  const stored = await readStoredGames();
  const merged = new Map(stored.games.map(game => [game.id, game]));
  let changed = false;

  for (const [id, game] of uniqueIncoming) {
    const previous = merged.get(id);
    if (!previous || JSON.stringify(previous) !== JSON.stringify(game)) {
      merged.set(id, game);
      changed = true;
    }
  }

  if (changed) {
    await put(GAMES_PATH, JSON.stringify([...merged.values()]), {
      access: "private",
      contentType: "application/json",
      allowOverwrite: true,
      ...(stored.etag ? { ifMatch: stored.etag } : {})
    });
  }

  return uniqueIncoming.size;
}

export async function getAnnotations(_gameId: string) {
  throw new Error("Annotation storage is not implemented.");
}

export async function putAnnotations(_gameId: string, _annotations: unknown) {
  throw new Error("Annotation storage is not implemented.");
}
