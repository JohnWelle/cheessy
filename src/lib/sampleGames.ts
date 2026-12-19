import type { Game } from "../types";

export const sampleGames: Game[] = [
  {
    id: "sample-001",
    source: "chesscom",
    date: "2026-12-18",
    white: "Bagge6969",
    black: "ExampleOpponent",
    result: "1-0",
    myColor: "white",
    opening: "Sicilian Defense: Alapin Variation",
    eco: "B22",
    timeControl: "600+5",
    pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.18"]\n[White "Bagge6969"]\n[Black "ExampleOpponent"]\n[Result "1-0"]\n[ECO "B22"]\n[Opening "Sicilian Defense: Alapin Variation"]\n\n1. e4 c5 2. c3 Nc6 3. d4 cxd4 4. cxd4 d5 5. Nc3 e6 6. Nf3 Bb4 7. e5 Nge7 8. Bd3 O-O 1-0`
  },
  {
    id: "sample-002",
    source: "chesscom",
    date: "2026-12-16",
    white: "OpponentTwo",
    black: "Bagge6969",
    result: "0-1",
    myColor: "black",
    opening: "Queen's Pawn Game",
    eco: "D00",
    timeControl: "600+5",
    pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.16"]\n[White "OpponentTwo"]\n[Black "Bagge6969"]\n[Result "0-1"]\n[ECO "D00"]\n\n1. d4 d5 2. Nc3 e6 3. a3 c5 4. Bf4 cxd4 5. Qxd4 Nc6 6. Qd3 Nf6 0-1`
  }
];
