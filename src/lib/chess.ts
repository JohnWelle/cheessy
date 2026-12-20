import { Chess } from "chess.js";

export function parsePgn(pgn: string) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess;
}
export function getPositions(pgn: string) {
  const chess = parsePgn(pgn);
  const history = chess.history({ verbose: true });
  const replay = new Chess();
  const positions = [replay.fen()];
  for (const move of history) {
    replay.move(move);
    positions.push(replay.fen());
  }
  return { moves: history, positions, result: chess.header().Result ?? "*" };
}
