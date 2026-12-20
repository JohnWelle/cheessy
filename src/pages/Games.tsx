import { useMemo, useState } from "react";
import type { Game, GameFilters } from "../types";
import GameFiltersView from "../components/GameFilters";

export default function Games({ games, onOpen }: { games: Game[]; onOpen: (g: Game) => void }) {
  const [filters, setFilters] = useState<GameFilters>({ q:"", opening:"", result:"", color:"", opponent:"" });
  const openings = [...new Set(games.map(g => g.opening).filter(Boolean))].sort();
  const visible = useMemo(() => games.filter(g => {
    const opponent = g.myColor === "white" ? g.black : g.white;
    const outcome = g.result === "1/2-1/2" ? "draw" :
      (g.result === "1-0" && g.myColor === "white") || (g.result === "0-1" && g.myColor === "black") ? "win" : "loss";
    const q = filters.q.toLowerCase();
    return (!q || `${opponent} ${g.opening} ${g.eco}`.toLowerCase().includes(q))
      && (!filters.opening || g.opening === filters.opening)
      && (!filters.result || outcome === filters.result)
      && (!filters.color || g.myColor === filters.color);
  }), [games, filters]);
  return <div>
    <div className="section-heading"><div><p className="eyebrow">LIBRARY</p><h2>Games</h2></div><span>{visible.length} games</span></div>
    <GameFiltersView value={filters} onChange={setFilters} openings={openings} />
    <div className="game-table">
      {visible.map(g => {
        const opponent = g.myColor === "white" ? g.black : g.white;
        const outcome = g.result === "1/2-1/2" ? "Draw" :
          (g.result === "1-0" && g.myColor === "white") || (g.result === "0-1" && g.myColor === "black") ? "Win" : "Loss";
        return <button className="game-row" key={g.id} onClick={() => onOpen(g)}>
          <span><strong>{opponent}</strong><small>{g.date} · {g.myColor}</small></span>
          <span className="opening-cell">{g.opening || g.eco || "Unknown opening"}</span>
          <span className={`result ${outcome.toLowerCase()}`}>{outcome}</span>
        </button>;
      })}
      {!visible.length && <p className="empty">No games match those filters.</p>}
    </div>
  </div>;
}
