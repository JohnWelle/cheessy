import { useMemo } from "react";
import { Chess } from "chess.js";

const glyph: Record<string, string> = {
  wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",
  bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟︎"
};
export default function Board({ fen }: { fen: string }) {
  const board = useMemo(() => new Chess(fen).board(), [fen]);
  return <div className="board" role="img" aria-label="Chess position">
    {board.flatMap((rank, r) => rank.map((piece, c) => {
      const square = `${"abcdefgh"[c]}${8-r}`;
      return <div key={square} className={`square ${(r+c)%2 ? "dark" : "light"}`}>
        {piece && <span className={piece.color === "w" ? "white-piece" : "black-piece"}>
          {glyph[`${piece.color === "w" ? "w" : "b"}${piece.type}`]}
        </span>}
        {c === 0 && <small className="rank-label">{8-r}</small>}
        {r === 7 && <small className="file-label">{"abcdefgh"[c]}</small>}
      </div>;
    }))}
  </div>;
}
