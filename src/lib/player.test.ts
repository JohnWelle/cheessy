import { describe, expect, it } from "vitest";
import type { Game } from "../types";
import { getDefaultOrientation, getGameOutcome, getPlayerColor } from "./player";

const game: Game = {
  id: "g1", source: "chesscom", date: "", white: "WhitePlayer", black: "BlackPlayer",
  result: "1-0", opening: "", eco: "", timeControl: "", pgn: "1. e4 e5"
};

describe("viewer-relative game helpers", () => {
  it("derives the observing player's colour without storing it on the game", () => {
    expect(getPlayerColor(game, "whiteplayer")).toBe("white");
    expect(getPlayerColor(game, "BLACKPLAYER")).toBe("black");
    expect(getPlayerColor(game, "someone-else")).toBeNull();
  });

  it("defaults observers who are not players to the white orientation", () => {
    expect(getDefaultOrientation(game, "someone-else")).toBe("white");
    expect(getDefaultOrientation(game, "BlackPlayer")).toBe("black");
  });

  it("calculates outcomes from the observer's perspective", () => {
    expect(getGameOutcome(game, "WhitePlayer")).toBe("win");
    expect(getGameOutcome(game, "BlackPlayer")).toBe("loss");
    expect(getGameOutcome({ ...game, result: "1/2-1/2" }, "BlackPlayer")).toBe("draw");
    expect(getGameOutcome(game, "spectator")).toBe("unknown");
  });
});
