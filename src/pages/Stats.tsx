import type { Game } from "../types";
import { getGameOutcome } from "../lib/player";

export default function Stats({ games, viewerUsername }: { games: Game[]; viewerUsername: string }) {
  const outcomes = games.map(game => getGameOutcome(game, viewerUsername));
  const wins = outcomes.filter(outcome => outcome === "win").length;
  const losses = outcomes.filter(outcome => outcome === "loss").length;
  const draws = outcomes.filter(outcome => outcome === "draw").length;
  const ratedGames = wins + losses + draws;
  const pct = ratedGames ? Math.round(wins / ratedGames * 100) : 0;
  const openings = Object.entries(games.reduce<Record<string, number>>((a, g) => {
    const k = g.opening || "Unknown";
    a[k] = (a[k] || 0) + 1;
    return a;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return <div>
    <p className="eyebrow">YOUR CHESS, IN NUMBERS</p><h2>Overview</h2>
    <div className="stat-grid">
      <article className="stat-card"><span>Games</span><strong>{games.length}</strong></article>
      <article className="stat-card"><span>Wins</span><strong>{wins}</strong></article>
      <article className="stat-card"><span>Losses</span><strong>{losses}</strong></article>
      <article className="stat-card"><span>Draws</span><strong>{draws}</strong></article>
    </div>
    <div className="stats-columns"><section className="panel"><h3>Win rate</h3><strong className="big-number">{pct}%</strong><p className="muted">{ratedGames ? "Wins divided by games with a known player outcome." : "Set your Chess.com username to see player-relative results."}</p></section>
      <section className="panel"><h3>Most played openings</h3>{openings.map(([name, count]) => <div className="opening-stat" key={name}><span>{name}</span><strong>{count}</strong></div>)}</section>
    </div>
  </div>;
}
