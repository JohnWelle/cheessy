export type { Game, PlayerColor } from "./schemas/game";

export interface GameFilters {
  q: string;
  opening: string;
  result: string;
  color: string;
  opponent: string;
}
