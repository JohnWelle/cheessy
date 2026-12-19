import type { Move } from "chess.js";

export default function MoveList({
  moves, active, onSelect
}: {
  moves: Move[];
  active: number;
  onSelect: (ply: number) => void;
}) {
  return <div className="move-list">
    {moves.map((m, i) => <button key={`${m.from}${m.to}${i}`}
      className={active === i + 1 ? "move active" : "move"}
      onClick={() => onSelect(i + 1)}>
      {i % 2 === 0 && <span className="move-number">{Math.floor(i / 2) + 1}.</span>}
      {m.san}
    </button>)}
  </div>;
}
