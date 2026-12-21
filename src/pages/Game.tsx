import { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import type { Game } from "../types";
import { getDefaultOrientation } from "../lib/player";
import Board from "../components/Board";
import MoveList from "../components/MoveList";
import { GameAnnotationsSchema, type BoardMark, type MarkColor } from "../schemas/annotations";

const colors: MarkColor[] = ["lime", "red", "blue", "yellow"];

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
  const [tool, setTool] = useState<"arrow" | "highlight">("arrow");
  const [color, setColor] = useState<MarkColor>("lime");
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const storageKey = `cheessy.board-marks.${game.id}`;
  const [annotations, setAnnotations] = useState<Record<string, BoardMark[]>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return {};
      const parsed = GameAnnotationsSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(annotations)); }
    catch { /* Private browsing or a full storage quota must not break replay. */ }
  }, [annotations, storageKey]);

  const defaultOrientation = getDefaultOrientation(game, viewerUsername);
  const orientation = isBoardFlipped
    ? defaultOrientation === "white" ? "black" : "white"
    : defaultOrientation;
  const fen = replay.positions[Math.min(ply, replay.positions.length - 1)];
  const currentMarks = annotations[String(ply)] ?? [];
  const updateCurrentMarks = (marks: BoardMark[]) => {
    setAnnotations(current => {
      const next = { ...current };
      if (marks.length) next[String(ply)] = marks;
      else delete next[String(ply)];
      return next;
    });
  };
  const handleSquareClick = (square: string) => {
    if (tool === "highlight") {
      const existing = currentMarks.findIndex(mark => mark.type === "highlight" && mark.from === square);
      updateCurrentMarks(existing >= 0
        ? currentMarks.filter((_, index) => index !== existing)
        : [...currentMarks, { type: "highlight", from: square, color }]);
      return;
    }
    if (!pendingFrom) {
      setPendingFrom(square);
      return;
    }
    if (pendingFrom !== square) {
      updateCurrentMarks([...currentMarks, { type: "arrow", from: pendingFrom, to: square, color }]);
    }
    setPendingFrom(null);
  };
  const undoMark = () => {
    setPendingFrom(null);
    updateCurrentMarks(currentMarks.slice(0, -1));
  };
  const clearMarks = () => {
    setPendingFrom(null);
    updateCurrentMarks([]);
  };

  return <div>
    <button className="back-link" onClick={onBack}>← All games</button>
    <div className="marquee-text"><span>*** WELCOME TO THE CHEESSY SUPER-ANALYSIS ZONE *** BEST VIEWED IN NETSCAPE NAVIGATOR ***</span></div>
    <pre className="ascii-banner" aria-label="ASCII chess knight">
{String.raw`      ,.
     /\\
    /  \\
   |    |
   | () |
   |    |
  /|____|\\
 /________\\
    /  \\
   /____\\
  CHEESSY 1994`}
    </pre>
    <div className="section-heading"><div><p className="eyebrow">{game.date} · {game.eco}</p><h2>{game.white} vs {game.black}</h2></div><strong>{game.result}</strong></div>
    <div className="replay-layout">
      <div>
        <div className="replay-controls"><button onClick={() => setIsBoardFlipped(value => !value)} aria-pressed={isBoardFlipped}>↻ Flip board</button></div>
        <Board fen={fen} orientation={orientation} marks={currentMarks} onSquareClick={handleSquareClick} />
        <div className="doodle-tools" aria-label="Board doodle tools">
          <button className={tool === "arrow" ? "tool-active" : ""} onClick={() => { setTool("arrow"); setPendingFrom(null); }}>Arrow</button>
          <button className={tool === "highlight" ? "tool-active" : ""} onClick={() => { setTool("highlight"); setPendingFrom(null); }}>Circle / square</button>
          <span className="tool-hint">{pendingFrom ? `From ${pendingFrom}: choose destination` : tool === "arrow" ? "Tap two squares to draw an arrow" : "Tap a square to highlight it"}</span>
          <div className="color-tools" aria-label="Doodle colour">
            {colors.map(value => <button key={value} className={`color-choice ${value} ${color === value ? "selected" : ""}`}
              aria-label={`${value} doodle colour`} aria-pressed={color === value} onClick={() => setColor(value)} />)}
          </div>
          <button onClick={undoMark} disabled={!currentMarks.length && !pendingFrom}>Undo</button>
          <button onClick={clearMarks} disabled={!currentMarks.length && !pendingFrom}>Clear ply</button>
        </div>
        <div className="replay-controls">
          <button onClick={() => { setPly(0); setPendingFrom(null); }}>↤</button><button onClick={() => { setPly(p => Math.max(0, p - 1)); setPendingFrom(null); }}>←</button>
          <span>{ply} / {replay.moves.length}</span>
          <button onClick={() => { setPly(p => Math.min(replay.moves.length, p + 1)); setPendingFrom(null); }}>→</button>
          <button onClick={() => { setPly(replay.moves.length); setPendingFrom(null); }}>↦</button>
        </div>
      </div>
      <div className="replay-side"><h3>Moves</h3><MoveList moves={replay.moves} active={ply} onSelect={move => { setPly(move); setPendingFrom(null); }} />
        <h3>Game journal</h3><textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What did you learn from this game?" />
        <button className="primary" onClick={() => alert("Journal persistence is not connected yet. Board doodles are saved in this browser.")}>Save note</button>
      </div>
    </div>
  </div>;
}
