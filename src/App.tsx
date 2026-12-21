import { useEffect, useState } from "react";
import type { Game } from "./types";
import { GameSchema } from "./schemas/game";
import { sampleGames } from "./lib/sampleGames";
import { getDiagnosticsTransportSnapshot, queueDiagnostic } from "./lib/diagnostics";
import type { DiagnosticsTransportEvent } from "./lib/diagnostics";
import Games from "./pages/Games";
import GamePage from "./pages/Game";
import Stats from "./pages/Stats";
import LiveObserver from "./pages/LiveObserver";

declare const __BUILD_ID__: string;
type View = "games" | "stats" | "observer";
type Diagnostic = {
  at: string; method: string; endpoint: string; status: number | string;
  durationMs: number; requestId: string; outcome: string; detail?: string;
};
function safeDetail(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.slice(0, 1200);
}
export default function App() {
  const [games, setGames] = useState<Game[]>(sampleGames);
  const [view, setView] = useState<View>("games");
  const [selected, setSelected] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [usingDemoData, setUsingDemoData] = useState(false);
  const [viewerUsername] = useState(() => localStorage.getItem("cheessy.username")?.trim() ?? "");
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [transportEvents, setTransportEvents] = useState<DiagnosticsTransportEvent[]>([]);
  const [transportSnapshot, setTransportSnapshot] = useState(getDiagnosticsTransportSnapshot());
  const [debugOpen, setDebugOpen] = useState(true);
  const [fetchingLatest, setFetchingLatest] = useState(false);
  const [importMessage, setImportMessage] = useState("");

  useEffect(() => {
    const handleTransport = (event: Event) => {
      const detail = (event as CustomEvent<DiagnosticsTransportEvent>).detail;
      setTransportEvents(previous => [detail, ...previous].slice(0, 50));
      setTransportSnapshot(getDiagnosticsTransportSnapshot());
    };
    window.addEventListener("cheessy:diagnostics-transport", handleTransport);
    return () => window.removeEventListener("cheessy:diagnostics-transport", handleTransport);
  }, []);

  function recordDiagnostic(entry: Diagnostic) {
    setDiagnostics(previous => [entry, ...previous].slice(0, 30));
    const { at, ...data } = entry;
    queueDiagnostic({ source: "app", at, data: data as unknown as Record<string, unknown> });
  }
  async function loadGames() {
    const requestId = crypto.randomUUID(); const started = performance.now(); let diagnosticRecorded = false;
    try {
      const response = await fetch("/api/games", { headers: { "x-request-id": requestId } });
      const body = await response.text(); const durationMs = Math.round(performance.now() - started);
      if (!response.ok) {
        recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: response.status, durationMs, requestId, outcome: "HTTP error", detail: safeDetail(body) });
        diagnosticRecorded = true; throw new Error(`Game API returned ${response.status}`);
      }
      let payload: unknown; try { payload = JSON.parse(body); } catch { throw new Error("Response was not valid JSON"); }
      if (!payload || typeof payload !== "object" || !("games" in payload) || !Array.isArray(payload.games)) throw new Error("Response did not contain a games array");
      const parsed = GameSchema.array().safeParse(payload.games); if (!parsed.success) throw new Error("Response contained invalid game records");
      setGames(parsed.data); setUsingDemoData(false);
      recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: response.status, durationMs, requestId, outcome: `OK — ${parsed.data.length} games returned` });
    } catch (error) {
      setGames(sampleGames); setUsingDemoData(true);
      if (!diagnosticRecorded) recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: "FETCH/PARSE ERROR", durationMs: Math.round(performance.now() - started), requestId, outcome: "Demo fallback activated", detail: error instanceof Error ? error.message : "Unknown client error" });
    } finally { setLoading(false); }
  }
  async function runFetchLatest() {
    if (fetchingLatest) return;
    setFetchingLatest(true); setImportMessage("");
    const requestId = crypto.randomUUID(); const started = performance.now();
    try {
      const response = await fetch("/api/fetchLatest", { method: "POST", headers: { "x-request-id": requestId } });
      const body = await response.text(); const durationMs = Math.round(performance.now() - started);
      let detail = body; try { detail = JSON.stringify(JSON.parse(body), null, 2); } catch { /* retain response text */ }
      recordDiagnostic({ at: new Date().toISOString(), method: "POST", endpoint: "/api/fetchLatest", status: response.status, durationMs, requestId, outcome: response.ok ? "Fetch latest completed" : "Fetch latest failed", detail: safeDetail(detail) });
      setImportMessage(response.ok ? "Latest-games check completed. Reloading game library…" : `Fetch latest failed (HTTP ${response.status}). See diagnostics below.`);
      if (response.ok) await loadGames();
    } catch (error) {
      recordDiagnostic({ at: new Date().toISOString(), method: "POST", endpoint: "/api/fetchLatest", status: "NETWORK ERROR", durationMs: Math.round(performance.now() - started), requestId, outcome: "Fetch latest request failed", detail: error instanceof Error ? error.message : "Unknown client error" });
      setImportMessage("Fetch latest request failed. See diagnostics below.");
    } finally { setFetchingLatest(false); }
  }
  useEffect(() => { void (async () => { await loadGames(); await runFetchLatest(); })(); }, []);
  const diagnosticReport = JSON.stringify({
    app: "Cheessy", buildId: __BUILD_ID__, page: window.location.href.split("?")[0], userAgent: navigator.userAgent,
    generatedAt: new Date().toISOString(), usingDemoData, gameCount: games.length,
    transport: { ...transportSnapshot, recentEvents: transportEvents },
    events: diagnostics
  }, null, 2);
  async function copyDiagnostics() {
    try { await navigator.clipboard.writeText(diagnosticReport); setImportMessage("Diagnostics copied to clipboard."); }
    catch { setImportMessage("Clipboard access unavailable. Select and copy the report text below."); }
  }
  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="/" onClick={event => { event.preventDefault(); setSelected(null); setView("games"); }}>
        <span className="brand-mark">♞</span><span>cheessy</span>
      </a>
      <nav aria-label="Main navigation">
        <button className={!selected && view === "games" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("games"); }}>Games</button>
        <button className={!selected && view === "observer" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("observer"); }}>Observer</button>
        <button className={!selected && view === "stats" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("stats"); }}>Stats</button>
      </nav>
      <span className="topbar-caption">YOUR CHESS, UNDER REVIEW</span>
    </header>
    <main className="main-content">
      {usingDemoData && <div className="notice" role="status"><strong>Demo library</strong><span>The game API could not be read, so sample games are shown.</span></div>}
      {loading && <p className="loading-label">Checking your game library…</p>}
      {selected ? <GamePage game={selected} viewerUsername={viewerUsername} onBack={() => setSelected(null)} />
        : view === "games" ? <Games games={games} viewerUsername={viewerUsername} onOpen={setSelected} />
        : view === "observer" ? <LiveObserver onLibraryUpdated={() => void loadGames()} />
        : <Stats games={games} viewerUsername={viewerUsername} />}
      <section className="debug-panel">
        <button className="debug-heading" onClick={() => setDebugOpen(value => !value)} aria-expanded={debugOpen}>
          <span>Diagnostics <small>{diagnostics.length} app events · {transportEvents.length} transport events</small></span><span>{debugOpen ? "−" : "+"}</span>
        </button>
        {debugOpen && <>
          <p className="debug-help">Upload queue: {transportSnapshot.queueDepth} pending · {transportSnapshot.sending ? "sending" : "idle"} · {transportSnapshot.retryCount} retries · {transportSnapshot.droppedEvents} dropped. Last success: {transportSnapshot.lastSuccessAt ?? "never"}.</p>
          {transportSnapshot.lastFailure && <p className="debug-help" role="alert">Last diagnostics upload failure: {transportSnapshot.lastFailure}</p>}
          <p className="debug-help">Temporary troubleshooting tools. Reports exclude secrets and PGN contents. Upload failures are recorded locally and are not recursively uploaded.</p>
          <div className="debug-import">
            <button className="primary" disabled={fetchingLatest} onClick={() => void runFetchLatest()}>{fetchingLatest ? "Checking Chess.com…" : "Fetch latest games"}</button>
          </div>
          {importMessage && <p className="debug-help" role="status">{importMessage}</p>}
          <div className="debug-actions"><button onClick={() => void loadGames()}>Retry game API</button><button onClick={() => void copyDiagnostics()}>Copy report</button><button onClick={() => setDiagnostics([])}>Clear</button></div>
          <textarea className="debug-report" readOnly rows={Math.min(18, Math.max(7, diagnostics.length * 2 + transportEvents.length + 4))} value={diagnosticReport} />
        </>}
      </section>
    </main>
    <footer className="footer">CHEESSY <span>·</span> REPLAY. REVIEW. IMPROVE. <span>·</span> BUILD <code title={__BUILD_ID__}>{__BUILD_ID__ === "local" ? "local" : __BUILD_ID__.slice(0, 12)}</code></footer>
  </div>;
}
