import { useEffect, useState } from "react";
import type { Game } from "./types";
import { sampleGames } from "./lib/sampleGames";
import Games from "./pages/Games";
import GamePage from "./pages/Game";
import Stats from "./pages/Stats";

type View = "games" | "stats";

export default function App() {
  const [games, setGames] = useState<Game[]>(sampleGames);
  const [view, setView] = useState<View>("games");
  const [selected, setSelected] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [usingDemoData, setUsingDemoData] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadGames() {
      try {
        const response = await fetch("/api/games");
        if (!response.ok) throw new Error(`Game API returned ${response.status}`);
        const payload = await response.json() as { games?: Array<Omit<Game, "myColor"> & { myColor?: Game["myColor"] }> };
        if (!Array.isArray(payload.games)) throw new Error("Unexpected games response");
        const username = (localStorage.getItem("cheessy.username") ?? "").toLowerCase();
        const loaded = payload.games.map(game => ({
          ...game,
          myColor: game.myColor ?? (username && game.white.toLowerCase() === username ? "white" : "black")
        }));
        if (!cancelled) {
          setGames(loaded);
          setUsingDemoData(false);
        }
      } catch {
        if (!cancelled) {
          setGames(sampleGames);
          setUsingDemoData(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadGames();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={event => { event.preventDefault(); setSelected(null); setView("games"); }}>
          <span className="brand-mark">♞</span>
          <span>cheessy</span>
        </a>
        <nav aria-label="Main navigation">
          <button className={!selected && view === "games" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("games"); }}>Games</button>
          <button className={!selected && view === "stats" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("stats"); }}>Stats</button>
        </nav>
        <span className="topbar-caption">YOUR CHESS, UNDER REVIEW</span>
      </header>

      <main className="main-content">
        {usingDemoData && (
          <div className="notice" role="status">
            <strong>Demo library</strong>
            <span>The game store is not connected yet, so these are sample games.</span>
          </div>
        )}
        {loading && <p className="loading-label">Checking your game library…</p>}
        {selected
          ? <GamePage game={selected} onBack={() => setSelected(null)} />
          : view === "games"
            ? <Games games={games} onOpen={setSelected} />
            : <Stats games={games} />}
      </main>
      <footer className="footer">CHEESSY <span>·</span> REPLAY. REVIEW. IMPROVE.</footer>
    </div>
  );
}
