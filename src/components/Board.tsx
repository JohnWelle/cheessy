import { useMemo } from "react";
import { Chess } from "chess.js";
import type { PlayerColor } from "../types";

const glyph: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟︎"
};
export default function Board({ fen, orientation = "white" }: { fen: string; orientation?: PlayerColor }) {
  const board = useMemo(() => {
    const position = new Chess(fen).board();
    return orientation === "black"
      ? position.slice().reverse().map(rank => rank.slice().reverse())
      : position;
  }, [fen, orientation]);
  return <div className="board" role="img" aria-label={`Chess position, ${orientation} side at the bottom`}>
    {board.flatMap((rank, r) => rank.map((piece, c) => {
      const square = orientation === "white"
        ? `${"abcdefgh"[c]}${8 - r}`
        : `${"abcdefgh"[7 - c]}${r + 1}`;
      return <div key={square} className={`square ${(r + c) % 2 ? "dark" : "light"}`}>
        {piece && <span className={piece.color === "w" ? "white-piece" : "black-piece"}>
          {glyph[`${piece.color === "w" ? "w" : "b"}${piece.type}`]}
        </span>}
        {c === 0 && <small className="rank-label">{orientation === "white" ? 8 - r : r + 1}</small>}
        {r === 7 && <small className="file-label">{"abcdefgh"[orientation === "white" ? c : 7 - c]}</small>}
      </div>;
    }))}
  </div>;
}
