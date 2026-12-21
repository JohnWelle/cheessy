import { useMemo } from "react";
import { Chess } from "chess.js";
import type { PlayerColor } from "../types";
import type { BoardMark, MarkColor } from "../schemas/annotations";

const glyph: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟︎"
};
const markColors: Record<MarkColor, string> = {
  lime: "#00ff00", red: "#ff3333", blue: "#33ccff", yellow: "#ffff00"
};

export default function Board({
  fen,
  orientation = "white",
  marks = [],
  onSquareClick
}: {
  fen: string;
  orientation?: PlayerColor;
  marks?: BoardMark[];
  onSquareClick?: (square: string) => void;
}) {
  const board = useMemo(() => {
    const position = new Chess(fen).board();
    return orientation === "black"
      ? position.slice().reverse().map(rank => rank.slice().reverse())
      : position;
  }, [fen, orientation]);

  const point = (square: string) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    const column = orientation === "white" ? file : 7 - file;
    const row = orientation === "white" ? 8 - rank : rank - 1;
    return { x: (column + 0.5) * 12.5, y: (row + 0.5) * 12.5 };
  };

  return <div className="board-wrap">
    <div className="board" role="group" aria-label={`Interactive chess position, ${orientation} side at the bottom`}>
      {board.flatMap((rank, r) => rank.map((piece, c) => {
        const square = orientation === "white"
          ? `${"abcdefgh"[c]}${8 - r}`
          : `${"abcdefgh"[7 - c]}${r + 1}`;
        return <button
          type="button"
          key={square}
          className={`square ${(r + c) % 2 ? "dark" : "light"}`}
          onClick={() => onSquareClick?.(square)}
          aria-label={`${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ", empty"}`}
          title={square}
        >
          {piece && <span className={piece.color === "w" ? "white-piece" : "black-piece"}>
            {glyph[`${piece.color === "w" ? "w" : "b"}${piece.type}`]}
          </span>}
          {c === 0 && <small className="rank-label">{orientation === "white" ? 8 - r : r + 1}</small>}
          {r === 7 && <small className="file-label">{"abcdefgh"[orientation === "white" ? c : 7 - c]}</small>}
        </button>;
      }))}
    </div>
    <svg className="board-ink" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        {(Object.keys(markColors) as MarkColor[]).map(color => <marker
          key={color} id={`arrow-${color}`} markerWidth="5" markerHeight="5"
          refX="4" refY="2.5" orient="auto" markerUnits="userSpaceOnUse"
        ><path d="M0,0 L5,2.5 L0,5 Z" fill={markColors[color]} /></marker>)}
      </defs>
      {marks.map((mark, index) => {
        const start = point(mark.from);
        const color = markColors[mark.color];
        if (mark.type === "highlight") {
          return <circle key={index} cx={start.x} cy={start.y} r="5.1" fill={color} fillOpacity=".25" stroke={color} strokeWidth=".8" />;
        }
        const end = point(mark.to);
        return <line key={index} x1={start.x} y1={start.y} x2={end.x} y2={end.y}
          stroke={color} strokeWidth="1.25" strokeLinecap="round" markerEnd={`url(#arrow-${mark.color})`} />;
      })}
    </svg>
  </div>;
}
