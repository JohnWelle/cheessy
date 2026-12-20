export type PlayerColor = "white" | "black";

export interface Game {
  id: string;
  source: string;
  date: string;
  white: string;
  black: string;
  result: string;
  myColor: PlayerColor;
  opening: string;
  eco: string;
  timeControl: string;
  pgn: string;
}

export interface GameFilters {
  q: string;
  opening: string;
  result: string;
  color: string;
  opponent: string;
}
