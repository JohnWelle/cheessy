import { useEffect, useState } from "react";
import type { Game } from "./types";
import { GameSchema } from "./schemas/game";
import { sampleGames } from "./lib/sampleGames";
import Games from "./pages/Games";
import GamePage from "./pages/Game";
import Stats from "./pages/Stats";

type View = "games" | "stats";
type Diagnostic = {
  at: string;
  method: string;
  endpoint: string;
  status: number | string;
  durationMs: number;
  requestId: string;
  outcome: string;
  detail?: string;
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
  const [debugOpen, setDebugOpen] = useState(true);
  const [importSecret, setImportSecret] = useState("");
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");

  function recordDiagnostic(entry: Diagnostic) {
    setDiagnostics(previous => [entry, ...previous].slice(0, 30));
  }

  async function inspectServerEnvironment() {
    if (!importSecret.trim()) return;
    const requestId = crypto.randomUUID();
    const started = performance.now();
    try {
      const response = await fetch("/api/diagnostics/env", {
        headers: { Authorization: `Bearer ${importSecret}`, "x-request-id": requestId }
      });
      const body = await response.text();
      let detail = body;
      try { detail = JSON.stringify(JSON.parse(body), null, 2); } catch { /* retain response text */ }
      recordDiagnostic({
        at: new Date().toISOString(),
        method: "GET",
        endpoint: "/api/diagnostics/env",
        status: response.status,
        durationMs: Math.round(performance.now() - started),
        requestId,
        outcome: response.ok ? "Server environment inspected" : "Environment inspection failed",
        detail: safeDetail(detail)
      });
      setImportMessage(response.ok ? "Server environment details added to diagnostics." : `Environment inspection failed (HTTP ${response.status}).`);
    } catch (error) {
      recordDiagnostic({
        at: new Date().toISOString(),
        method: "GET",
        endpoint: "/api/diagnostics/env",
        status: "NETWORK ERROR",
        durationMs: Math.round(performance.now() - started),
        requestId,
        outcome: "Environment inspection failed",
        detail: error instanceof Error ? error.message : "Unknown client error"
      });
      setImportMessage("Environment inspection failed. See diagnostics below.");
    }
  }

  async function loadGames() {
    const requestId = crypto.randomUUID();
    const started = performance.now();
    let diagnosticRecorded = false;
    try {
      const response = await fetch("/api/games", { headers: { "x-request-id": requestId } });
      const body = await response.text();
      const durationMs = Math.round(performance.now() - started);
      if (!response.ok) {
        recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: response.status, durationMs, requestId, outcome: "HTTP error", detail: safeDetail(body) });
        diagnosticRecorded = true;
        throw new Error(`Game API returned ${response.status}`);
      }
      let payload: unknown;
      try { payload = JSON.parse(body); } catch { throw new Error("Response was not valid JSON"); }
      if (!payload || typeof payload !== "object" || !("games" in payload) || !Array.isArray(payload.games)) {
        throw new Error("Response did not contain a games array");
      }
      const parsed = GameSchema.array().safeParse(payload.games);
      if (!parsed.success) throw new Error("Response contained invalid game records");
      setGames(parsed.data);
      setUsingDemoData(false);
      recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: response.status, durationMs, requestId, outcome: `OK — ${parsed.data.length} games returned` });
    } catch (error) {
      setGames(sampleGames);
      setUsingDemoData(true);
      if (!diagnosticRecorded) recordDiagnostic({ at: new Date().toISOString(), method: "GET", endpoint: "/api/games", status: "FETCH/PARSE ERROR", durationMs: Math.round(performance.now() - started), requestId, outcome: "Demo fallback activated", detail: error instanceof Error ? error.message : "Unknown client error" });
    } finally {
      setLoading(false);
    }
  }

  async function runImport() {
    if (!importSecret.trim() || importing) return;
    setImporting(true);
    setImportMessage("");
    const requestId = crypto.randomUUID();
    const started = performance.now();
    try {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { Authorization: `Bearer ${importSecret}`, "x-request-id": requestId }
      });
      const body = await response.text();
      const durationMs = Math.round(performance.now() - started);
      let detail = body;
      try { detail = JSON.stringify(JSON.parse(body), null, 2); } catch { /* retain response text */ }
      recordDiagnostic({ at: new Date().toISOString(), method: "POST", endpoint: "/api/import", status: response.status, durationMs, requestId, outcome: response.ok ? "Import completed" : "Import failed", detail: safeDetail(detail) });
      setImportMessage(response.ok ? "Import completed. Reloading game library…" : `Import failed (HTTP ${response.status}). See diagnostics below.`);
      if (response.ok) await loadGames();
    } catch (error) {
      recordDiagnostic({ at: new Date().toISOString(), method: "POST", endpoint: "/api/import", status: "NETWORK ERROR", durationMs: Math.round(performance.now() - started), requestId, outcome: "Import request failed", detail: error instanceof Error ? error.message : "Unknown client error" });
      setImportMessage("Import request failed. See diagnostics below.");
    } finally {
      setImportSecret("");
      setImporting(false);
    }
  }

  useEffect(() => { void loadGames(); }, []);

  const diagnosticReport = JSON.stringify({
    app: "Cheessy",
    page: window.location.href.split("?")[0],
    userAgent: navigator.userAgent,
    generatedAt: new Date().toISOString(),
    usingDemoData,
    gameCount: games.length,
    events: diagnostics
  }, null, 2);

  async function copyDiagnostics() {
    try { await navigator.clipboard.writeText(diagnosticReport); setImportMessage("Diagnostics copied to clipboard."); }
    catch { setImportMessage("Clipboard access unavailable. Select and copy the report text below."); }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={event => { event.preventDefault(); setSelected(null); setView("games"); }}>
          <span className="brand-mark">♞</span><span>cheessy</span>
        </a>
        <nav aria-label="Main navigation">
          <button className={!selected && view === "games" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("games"); }}>Games</button>
          <button className={!selected && view === "stats" ? "nav-link active" : "nav-link"} onClick={() => { setSelected(null); setView("stats"); }}>Stats</button>
        </nav>
        <span className="topbar-caption">YOUR CHESS, UNDER REVIEW</span>
      </header>
      <main className="main-content">
        {usingDemoData && <div className="notice" role="status"><strong>Demo library</strong><span>The game API could not be read, so sample games are shown.</span></div>}
        {loading && <p className="loading-label">Checking your game library…</p>}
        {selected ? <GamePage game={selected} viewerUsername={viewerUsername} onBack={() => setSelected(null)} /> : view === "games" ? <Games games={games} viewerUsername={viewerUsername} onOpen={setSelected} /> : <Stats games={games} viewerUsername={viewerUsername} />}
        <section className="debug-panel">
          <button className="debug-heading" onClick={() => setDebugOpen(value => !value)} aria-expanded={debugOpen}>
            <span>Diagnostics <small>{diagnostics.length} events</small></span><span>{debugOpen ? "−" : "+"}</span>
          </button>
          {debugOpen && <>
            <p className="debug-help">Temporary troubleshooting tools. The report excludes secrets and PGN contents.</p>
            <label className="debug-label" htmlFor="import-secret">Import secret (from Vercel environment variables)</label>
            <div className="debug-import">
              <input id="import-secret" type="password" autoComplete="off" value={importSecret} onChange={event => setImportSecret(event.target.value)} placeholder="Paste IMPORT_SECRET here" />
              <button className="primary" disabled={!importSecret.trim() || importing} onClick={() => void runImport()}>{importing ? "Importing…" : "Run import"}</button>
            </div>
            {importMessage && <p className="debug-help" role="status">{importMessage}</p>}
            <div className="debug-actions"><button disabled={!importSecret.trim()} onClick={() => void inspectServerEnvironment()}>Inspect server env</button><button onClick={() => void loadGames()}>Retry game API</button><button onClick={() => void copyDiagnostics()}>Copy report</button><button onClick={() => setDiagnostics([])}>Clear</button></div>
            <textarea className="debug-report" readOnly rows={Math.min(14, Math.max(5, diagnostics.length * 3 + 4))} value={diagnosticReport} />
          </>}
        </section>
      </main>
      <footer className="footer">CHEESSY <span>·</span> REPLAY. REVIEW. IMPROVE.</footer>
    </div>
  );
}
