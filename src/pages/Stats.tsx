import type { Game } from "../types";

export default function Stats({ games }: { games: Game[] }) {
  const wins = games.filter(g => (g.result === "1-0" && g.myColor === "white") || (g.result === "0-1" && g.myColor === "black")).length;
  const losses = games.filter(g => (g.result === "0-1" && g.myColor === "white") || (g.result === "1-0" && g.myColor === "black")).length;
  const draws = games.filter(g => g.result === "1/2-1/2").length;
  const pct = games.length ? Math.round(wins / games.length * 100) : 0;
  const openings = Object.entries(games.reduce<Record<string, number>>((a,g) => { const k=g.opening||"Unknown"; a[k]=(a[k]||0)+1; return a; }, {})).sort((a,b)=>b[1]-a[1]).slice(0,5);
  return <div>
    <p className="eyebrow">YOUR CHESS, IN NUMBERS</p><h2>Overview</h2>
    <div className="stat-grid">
      <article className="stat-card"><span>Games</span><strong>{games.length}</strong></article>
      <article className="stat-card"><span>Wins</span><strong>{wins}</strong></article>
      <article className="stat-card"><span>Losses</span><strong>{losses}</strong></article>
      <article className="stat-card"><span>Draws</span><strong>{draws}</strong></article>
    </div>
    <div className="stats-columns"><section className="panel"><h3>Win rate</h3><strong className="big-number">{pct}%</strong><p className="muted">Wins divided by all recorded games.</p></section>
      <section className="panel"><h3>Most played openings</h3>{openings.map(([name,count])=><div className="opening-stat" key={name}><span>{name}</span><strong>{count}</strong></div>)}</section>
    </div>
  </div>;
}
