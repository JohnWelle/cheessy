import { useMemo, useState } from "react";
import type { Game, GameFilters } from "../types";
import { getGameOutcome, getPlayerColor } from "../lib/player";
import GameFiltersView from "../components/GameFilters";

export default function Games({ games, viewerUsername, onOpen }: { games: Game[]; viewerUsername: string; onOpen: (g: Game) => void }) {
  const [filters, setFilters] = useState<GameFilters>({ q: "", opening: "", result: "", color: "", opponent: "" });
  const openings = [...new Set(games.map(g => g.opening).filter(Boolean))].sort();
  const visible = useMemo(() => games.filter(g => {
    const color = getPlayerColor(g, viewerUsername);
    const opponent = color === "white" ? g.black : color === "black" ? g.white : `${g.white} vs ${g.black}`;
    const outcome = getGameOutcome(g, viewerUsername);
    const q = filters.q.toLowerCase();
    return (!q || `${opponent} ${g.opening} ${g.eco}`.toLowerCase().includes(q))
      && (!filters.opening || g.opening === filters.opening)
      && (!filters.result || outcome === filters.result)
      && (!filters.color || color === filters.color);
  }), [games, filters, viewerUsername]);
  return <div>
    <div className="section-heading"><div><p className="eyebrow">LIBRARY</p><h2>Games</h2></div><span>{visible.length} games</span></div>
    <GameFiltersView value={filters} onChange={setFilters} openings={openings} />
    <div className="game-table">
      {visible.map(g => {
        const color = getPlayerColor(g, viewerUsername);
        const opponent = color === "white" ? g.black : color === "black" ? g.white : `${g.white} vs ${g.black}`;
        const outcome = getGameOutcome(g, viewerUsername);
        const label = outcome === "unknown" ? "—" : outcome[0].toUpperCase() + outcome.slice(1);
        return <button className="game-row" key={g.id} onClick={() => onOpen(g)}>
          <span><strong>{opponent}</strong><small>{g.date}{color ? ` · ${color}` : ""}</small></span>
          <span className="opening-cell">{g.opening || g.eco || "Unknown opening"}</span>
          <span className={outcome === "unknown" ? "result" : `result ${outcome}`}>{label}</span>
        </button>;
      })}
      {!visible.length && <p className="empty">No games match those filters.</p>}
    </div>
  </div>;
}
