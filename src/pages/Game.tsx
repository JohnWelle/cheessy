import { useMemo, useState } from "react";
import { Chess } from "chess.js";
import type { Game } from "../types";
import { getDefaultOrientation } from "../lib/player";
import Board from "../components/Board";
import MoveList from "../components/MoveList";

export default function GamePage({ game, viewerUsername, onBack }: { game: Game; viewerUsername: string; onBack: () => void }) {
  const replay = useMemo(() => {
    const c = new Chess(); c.loadPgn(game.pgn);
    const moves = c.history({ verbose: true });
    const positions = [new Chess().fen()];
    const walk = new Chess();
    for (const move of moves) { walk.move(move); positions.push(walk.fen()); }
    return { moves, positions };
  }, [game]);
  const [ply, setPly] = useState(replay.moves.length);
  const [note, setNote] = useState("");
  const [isBoardFlipped, setIsBoardFlipped] = useState(false);
  const defaultOrientation = getDefaultOrientation(game, viewerUsername);
  const orientation = isBoardFlipped
    ? defaultOrientation === "white" ? "black" : "white"
    : defaultOrientation;
  const fen = replay.positions[Math.min(ply, replay.positions.length - 1)];
  return <div>
    <button className="back-link" onClick={onBack}>← All games</button>
    <div className="section-heading"><div><p className="eyebrow">{game.date} · {game.eco}</p><h2>{game.white} vs {game.black}</h2></div><strong>{game.result}</strong></div>
    <div className="replay-layout">
      <div>
        <div className="replay-controls"><button onClick={() => setIsBoardFlipped(value => !value)} aria-pressed={isBoardFlipped}>↻ Flip board</button></div>
        <Board fen={fen} orientation={orientation} />
        <div className="replay-controls">
          <button onClick={() => setPly(0)}>↤</button><button onClick={() => setPly(p => Math.max(0, p - 1))}>←</button>
          <span>{ply} / {replay.moves.length}</span>
          <button onClick={() => setPly(p => Math.min(replay.moves.length, p + 1))}>→</button>
          <button onClick={() => setPly(replay.moves.length)}>↦</button>
        </div>
      </div>
      <div className="replay-side"><h3>Moves</h3><MoveList moves={replay.moves} active={ply} onSelect={setPly} />
        <h3>Game journal</h3><textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What did you learn from this game?" />
        <button className="primary" onClick={() => alert("Annotation persistence is the next wiring step. Your draft is still visible above.")}>Save note</button>
      </div>
    </div>
  </div>;
}
