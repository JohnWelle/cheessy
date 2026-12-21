import { useEffect, useState } from "react";
import type { Game } from "./types";
import { GameSchema } from "./schemas/game";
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
  const [viewerUsername] = useState(() => localStorage.getItem("cheessy.username")?.trim() ?? "");

  useEffect(() => {
    let cancelled = false;
    async function loadGames() {
      try {
        const response = await fetch("/api/games");
        if (!response.ok) throw new Error(`Game API returned ${response.status}`);
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("games" in payload) || !Array.isArray(payload.games)) {
          throw new Error("Unexpected games response");
        }
        const parsed = GameSchema.array().safeParse(payload.games);
        if (!parsed.success) throw new Error("Game API returned invalid game records");
        if (!cancelled) {
          setGames(parsed.data);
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
          <div className="notice blink" role="status">
            <strong>Demo library</strong>
            <span>The game store is not connected yet, so these are sample games.</span>
          </div>
        )}
        {loading && <p className="loading-label">Checking your game library…</p>}
        {selected
          ? <GamePage game={selected} viewerUsername={viewerUsername} onBack={() => setSelected(null)} />
          : view === "games"
            ? <Games games={games} viewerUsername={viewerUsername} onOpen={setSelected} />
            : <Stats games={games} viewerUsername={viewerUsername} />}
      </main>
      <footer className="footer"><div className="marquee-text"><span>CHEESSY 1994 ✦ REPLAY ✦ REVIEW ✦ IMPROVE ✦ ASCII ART ✦ NO FRAMES? NO PROBLEM ✦</span></div></footer>
    </div>
  );
}
