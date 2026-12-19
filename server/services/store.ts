import type { ImportedGame } from "../importers/types";

// Storage adapter seam. Replace this in the next pass with a small pg/Neon
// implementation. The API currently returns a clear setup error if DB is absent.
export async function listGames(): Promise<ImportedGame[]> {
  throw new Error("Database adapter not configured yet. Set DATABASE_URL and wire server/services/postgres.ts.");
}
export async function getGame(_id: string): Promise<ImportedGame | null> {
  throw new Error("Database adapter not configured yet.");
}
export async function saveGames(_games: ImportedGame[]): Promise<number> {
  throw new Error("Database adapter not configured yet.");
}
export async function getAnnotations(_gameId: string) {
  throw new Error("Database adapter not configured yet.");
}
export async function putAnnotations(_gameId: string, _annotations: unknown) {
  throw new Error("Database adapter not configured yet.");
}
