export interface ImportedGame {
  id: string;
  sourceGameId?: string;
  source: string;
  date: string;
  white: string;
  black: string;
  result: string;
  eco: string;
  opening: string;
  timeControl: string;
  pgn: string;
}
export interface GameImporter {
  source: string;
  fetchGames(username: string, since?: Date): Promise<ImportedGame[]>;
}
