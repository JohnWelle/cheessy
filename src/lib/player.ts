import type { Game, PlayerColor } from "../types";

export function getPlayerColor(game: Pick<Game, "white" | "black">, username: string): PlayerColor | null {
  const account = username.trim().toLowerCase();
  if (!account) return null;
  const isWhite = game.white.trim().toLowerCase() === account;
  const isBlack = game.black.trim().toLowerCase() === account;
  if (isWhite === isBlack) return null;
  return isWhite ? "white" : "black";
}

export function getDefaultOrientation(game: Pick<Game, "white" | "black">, username: string): PlayerColor {
  return getPlayerColor(game, username) ?? "white";
}

export function getGameOutcome(
  game: Pick<Game, "white" | "black" | "result">,
  username: string
): "win" | "loss" | "draw" | "unknown" {
  const color = getPlayerColor(game, username);
  if (!color) return "unknown";
  if (game.result === "1/2-1/2") return "draw";
  if (game.result === "*") return "unknown";
  const userWon = (game.result === "1-0" && color === "white")
    || (game.result === "0-1" && color === "black");
  return userWon ? "win" : "loss";
}
