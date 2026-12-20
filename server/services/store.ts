import type { ImportedGame } from "../importers/types";

// Persistence is intentionally left behind this adapter boundary for the next
// implementation step. The UI currently falls back to bundled demo games.
export async function listGames(): Promise<ImportedGame[]> {
  throw new Error("Game storage is not implemented.");
}
export async function getGame(_id: string): Promise<ImportedGame | null> {
  throw new Error("Game storage is not implemented.");
}
export async function saveGames(_games: ImportedGame[]): Promise<number> {
  throw new Error("Game storage is not implemented.");
}
export async function getAnnotations(_gameId: string) {
  throw new Error("Annotation storage is not implemented.");
}
export async function putAnnotations(_gameId: string, _annotations: unknown) {
  throw new Error("Annotation storage is not implemented.");
}
