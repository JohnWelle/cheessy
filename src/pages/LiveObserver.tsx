import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Chess } from "chess.js";
import type { PlayerColor } from "../types";
import Board from "../components/Board";
import MoveList from "../components/MoveList";
import { queueDiagnostic } from "../lib/diagnostics";

const MAX_ACTIVE_GAMES = 5;

type Note = { id: string; ply: number; fen: string; text: string; createdAt: string };
type PollRecord = {
  tickAt: string;
  elapsedMs: number;
  requestDurationMs: number;
  upstreamDurationMs?: number;
  upstreamStatus?: number;
  serverObservedAt?: string;
  moveListLength?: number;
  httpStatus: number | null;
  gameAvailable: boolean;
  finished?: boolean;
  moveCount?: number;
  plyCount?: number;
  isLiveGame?: boolean;
  gameStartTime?: number | null;
  gameEndTime?: number | null;
  lastMoveTime?: number | null;
  parserStage?: string;
  error?: string;
};
type Session = {
  id: string;
  type: "live" | "daily";
  url: string;
  status: "observing" | "finished" | "error";
  headers: Record<string, string>;
  pgn: string;
  fen: string;
  moveCount: number;
  lastPolledAt: string;
  startedAt?: string;
  firstDataAt?: string;
  pollHistory?: PollRecord[];
  error?: string;
  debugPayload?: string;
  debugParser?: string;
  notes: Note[];
};
type Snapshot = {
  gameId: string; gameType: "live" | "daily"; finished: boolean;
  plyCount: number; moveCount: number; currentFen: string; pgn: string;
  headers: Record<string, string>;
  saved: { newGames: number; updatedGames: number; unchangedGames: number } | null;
  saveStatus: "not_completed" | "saved" | "already_present" | "normalization_failed";
  saveError: string | null;
  diagnostics?: {
    observedAt?: string;
    upstreamStatus?: number;
    upstreamDurationMs?: number;
    gameStartTime?: number | null;
    gameEndTime?: number | null;
    lastMoveTime?: number | null;
    isLiveGame?: boolean;
    isFinished?: boolean;
    plyCount?: number;
    moveListLength?: number;
  };
};

const STORAGE_KEY = "cheessy.liveSessions.v1";
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}
function readSessions(): Session[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value as Session[] : [];
  } catch { return []; }
}
function parseGameUrl(raw: string): { id: string; type: "live" | "daily"; url: string } | null {
  try {
    const url = new URL(raw.trim());
    if (!/(^|\.)chess\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/\/(?:game|analysis\/game)\/(live|daily)\/(\d+)/i)
      ?? url.pathname.match(/\/(live|daily)\/game\/(\d+)/i);
    if (match) return { type: match[1].toLowerCase() as "live" | "daily", id: match[2], url: url.toString() };

    // Chess.com also shares completed games as /game/{id}.
    const completedMatch = url.pathname.match(/^\/game\/(\d+)\/?$/i);
    if (completedMatch) return { type: "live", id: completedMatch[1], url: url.toString() };
    return null;
  } catch { return null; }
}

export default function LiveObserver({ onLibraryUpdated }: { onLibraryUpdated: () => void }) {
  const [sessions, setSessions] = useState<Session[]>(readSessions);
  const [url, setUrl] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [clockNow, setClockNow] = useState(Date.now());
  const active = sessions.find(s => s.id === selectedId) ?? sessions[0] ?? null;
  const replay = useMemo(() => {
    if (!active?.pgn) return null;
    try {
      const chess = new Chess(); chess.loadPgn(active.pgn);
      const moves = chess.history({ verbose: true });
      const positions = [new Chess().fen()];
      const walk = new Chess();
      for (const move of moves) { walk.move(move); positions.push(walk.fen()); }
      return { moves, positions };
    } catch { return null; }
  }, [active?.pgn]);
  const [ply, setPly] = useState(0);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions)); }, [sessions]);
  useEffect(() => {
    if (!active || active.status === "finished") return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.status]);

  async function pollSession(session: Session) {
    const tickAt = new Date().toISOString();
    const startedAt = session.startedAt || tickAt;
    const elapsedMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
    const recordPoll = (record: Omit<PollRecord, "tickAt" | "elapsedMs">) => {
      queueDiagnostic({ source: "observer", at: tickAt, sessionId: session.id, data: { gameType: session.type, elapsedMs, ...record } });
      setSessions(previous => previous.map(s => {
        if (s.id !== session.id) return s;
        const history = [...(s.pollHistory ?? []), { tickAt, elapsedMs, ...record }].slice(-500);
        return {
          ...s,
          pollHistory: history,
          firstDataAt: record.gameAvailable ? (s.firstDataAt || tickAt) : s.firstDataAt,
          lastPolledAt: tickAt
        };
      }));
    };
    const requestStartedAt = Date.now();
    let httpStatus: number | null = null;
    try {
      const endpoint = `/api/live/${session.id}?type=${session.type}`;
      const response = await fetch(endpoint, { cache: "no-store" });
      httpStatus = response.status;
      const requestDurationMs = Date.now() - requestStartedAt;
      const body = await response.text();
      let payload: unknown;
      try { payload = JSON.parse(body); }
      catch {
        const preview = body.replace(/\\s+/g, " ").slice(0, 180);
        const error = `Observer API returned HTTP ${response.status} with a non-JSON response${preview ? `: ${preview}` : "."}`;
        recordPoll({ requestDurationMs, httpStatus, gameAvailable: false, error });
        setSessions(previous => previous.map(s => s.id === session.id ? { ...s, error, lastPolledAt: new Date().toISOString() } : s));
        return;
      }
      if (response.status === 404) {
        const detail = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
          ? payload.error : "Chess.com has not exposed this game yet.";
        const diagnostics = payload && typeof payload === "object" && "diagnostics" in payload && payload.diagnostics && typeof payload.diagnostics === "object"
          ? payload.diagnostics as Snapshot["diagnostics"] : undefined;
        recordPoll({
          requestDurationMs, upstreamDurationMs: diagnostics?.upstreamDurationMs, upstreamStatus: diagnostics?.upstreamStatus,
          serverObservedAt: diagnostics?.observedAt, moveListLength: diagnostics?.moveListLength, httpStatus, gameAvailable: false, error: detail,
          gameStartTime: diagnostics?.gameStartTime, gameEndTime: diagnostics?.gameEndTime,
          lastMoveTime: diagnostics?.lastMoveTime, isLiveGame: diagnostics?.isLiveGame
        });
        setSessions(previous => previous.map(s => s.id === session.id ? { ...s, error: undefined } : s));
        return;
      }
      if (!response.ok || !payload || typeof payload !== "object" || !("pgn" in payload)) {
        const detail = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
          ? payload.error : `HTTP ${response.status}`;
        const error = response.ok ? detail : `Observer API HTTP ${response.status}: ${detail}`;
        const debugPayload = payload && typeof payload === "object" && "debugPayload" in payload && typeof payload.debugPayload === "string"
          ? payload.debugPayload + (("debugPayloadTruncated" in payload && payload.debugPayloadTruncated === true) ? "\n\n[Payload truncated at 20,000 characters]" : "")
          : undefined;
        const parserError = payload && typeof payload === "object" && "parserError" in payload && typeof payload.parserError === "string"
          ? payload.parserError : undefined;
        const debugParser = payload && typeof payload === "object" && "debugParser" in payload
          ? JSON.stringify(payload.debugParser, null, 2) : undefined;
        const diagnostic = parserError ? `${error} · ${parserError}` : error;
        const diagnostics = payload && typeof payload === "object" && "diagnostics" in payload && payload.diagnostics && typeof payload.diagnostics === "object"
          ? payload.diagnostics as Snapshot["diagnostics"] : undefined;
        recordPoll({
          requestDurationMs, upstreamDurationMs: diagnostics?.upstreamDurationMs, serverObservedAt: diagnostics?.observedAt,
          httpStatus, gameAvailable: false, error: diagnostic,
          parserStage: payload && typeof payload === "object" && "parserStage" in payload && typeof payload.parserStage === "string" ? payload.parserStage : undefined,
          gameStartTime: diagnostics?.gameStartTime, gameEndTime: diagnostics?.gameEndTime,
          lastMoveTime: diagnostics?.lastMoveTime, isLiveGame: diagnostics?.isLiveGame,
          plyCount: diagnostics?.plyCount
        });
        setSessions(previous => previous.map(s => s.id === session.id ? { ...s, error: diagnostic, debugPayload, debugParser, lastPolledAt: new Date().toISOString() } : s));
        return;
      }
      const snapshot = payload as Snapshot;
      recordPoll({
        requestDurationMs, upstreamDurationMs: snapshot.diagnostics?.upstreamDurationMs,
        upstreamStatus: snapshot.diagnostics?.upstreamStatus, serverObservedAt: snapshot.diagnostics?.observedAt,
        moveListLength: snapshot.diagnostics?.moveListLength, httpStatus, gameAvailable: true, finished: snapshot.finished,
        moveCount: snapshot.moveCount, plyCount: snapshot.diagnostics?.plyCount,
        gameStartTime: snapshot.diagnostics?.gameStartTime,
        gameEndTime: snapshot.diagnostics?.gameEndTime,
        lastMoveTime: snapshot.diagnostics?.lastMoveTime,
        isLiveGame: snapshot.diagnostics?.isLiveGame
      });
      setSessions(previous => previous.map(s => {
        if (s.id !== session.id) return s;
        // Never let a stale callback response rewind an observed game.
        if (snapshot.moveCount < s.moveCount) return { ...s, lastPolledAt: new Date().toISOString(), error: undefined };
        return {
          ...s,
          status: snapshot.finished ? "finished" : "observing",
          pgn: snapshot.pgn,
          fen: snapshot.currentFen,
          headers: snapshot.headers,
          moveCount: snapshot.moveCount,
          lastPolledAt: new Date().toISOString(),
          error: undefined
        };
      }));
      if (snapshot.finished) {
        onLibraryUpdated();
        setMessage(snapshot.saveStatus === "already_present"
          ? "Game was already in the library; kept the existing record."
          : snapshot.saveStatus === "saved"
            ? "Game completed and saved to the library."
            : snapshot.saveError || "Game completed, but could not be normalized into the library.");
      }
    } catch (error) {
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : "Unknown transport error";
      recordPoll({ requestDurationMs: Date.now() - requestStartedAt, httpStatus, gameAvailable: false, error: detail });
      setSessions(previous => previous.map(s => s.id === session.id ? { ...s, error: `Could not reach the observer endpoint (${detail}).`, lastPolledAt: new Date().toISOString() } : s));
    }
  }

  useEffect(() => {
    const observing = sessions.filter(s => s.status !== "finished");
    if (!observing.length) return;
    let cancelled = false;
    let inFlight = false;
    const run = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try { await Promise.all(observing.map(pollSession)); }
      finally { inFlight = false; }
    };
    void run();
    const timer = window.setInterval(() => { void run(); }, 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [sessions.map(s => `${s.id}:${s.status}`).join("|")]);

  useEffect(() => {
    const handleRejected = (event: Event) => {
      const gameIds = (event as CustomEvent<{ gameIds?: string[] }>).detail?.gameIds ?? [];
      setMessage(gameIds.length
        ? `Server diagnostic limit reached (5 active games). Logging was not admitted for: ${gameIds.join(", ")}. It will be retried as slots become available.`
        : "Server diagnostic limit reached (5 active games).");
    };
    window.addEventListener("cheessy:diagnostics-rejected", handleRejected);
    return () => window.removeEventListener("cheessy:diagnostics-rejected", handleRejected);
  }, []);

  useEffect(() => { setPly(replay?.moves.length ?? 0); }, [active?.id, replay?.moves.length]);

  function addGameFromUrl(raw: string) {
    const parsed = parseGameUrl(raw);
    if (!parsed) { setMessage("Paste a valid Chess.com game URL."); return; }
    const existing = sessions.find(s => s.id === parsed.id);
    if (existing) { setSelectedId(existing.id); setMessage("That game is already in your observer list."); setUrl(""); return; }
    const activeCount = sessions.filter(s => s.status !== "finished").length;
    if (activeCount >= MAX_ACTIVE_GAMES) {
      setMessage(`Observer limit reached: at most ${MAX_ACTIVE_GAMES} unfinished games can be observed at once. Remove or finish a session first.`);
      return;
    }
    const next: Session = {
      ...parsed, status: "observing", headers: {}, pgn: "", fen: new Chess().fen(),
      moveCount: 0, lastPolledAt: "", startedAt: new Date().toISOString(), pollHistory: [], notes: []
    };
    setSessions(previous => [next, ...previous]);
    setSelectedId(next.id);
    setUrl("");
    setMessage("Game added. Waiting for the first snapshot…");
  }

  function addGame(event: FormEvent) {
    event.preventDefault();
    addGameFromUrl(url);
  }

  async function pasteAndObserve() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      setUrl(clipboardText);
      addGameFromUrl(clipboardText);
    } catch {
      setMessage("Clipboard access unavailable. Paste the Chess.com URL into the field instead.");
    }
  }

  async function copyDiagnostics() {
    if (!active) return;
    const report = {
      reportVersion: 1,
      exportedAt: new Date().toISOString(),
      session: {
        id: active.id,
        type: active.type,
        url: active.url,
        status: active.status,
        startedAt: active.startedAt,
        firstDataAt: active.firstDataAt,
        lastPolledAt: active.lastPolledAt,
        moveCount: active.moveCount,
        fen: active.fen,
        headers: active.headers,
        pgn: active.pgn,
        error: active.error
      },
      pollHistory: active.pollHistory ?? [],
      parserDiagnostics: active.debugParser ? JSON.parse(active.debugParser) : null,
      rawCallbackPayload: active.debugPayload ?? null
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setMessage("Observer diagnostics copied to clipboard.");
    } catch {
      setMessage("Clipboard access failed. Allow clipboard access and try again.");
    }
  }

  function saveNote() {
    if (!active || !noteDraft.trim()) return;
    const note: Note = {
      id: crypto.randomUUID(), ply, fen: replay?.positions[Math.min(ply, replay.positions.length - 1)] ?? active.fen,
      text: noteDraft.trim(), createdAt: new Date().toISOString()
    };
    setSessions(previous => previous.map(s => s.id === active.id ? { ...s, notes: [...s.notes, note] } : s));
    setNoteDraft("");
    setMessage("Note saved in this browser.");
  }

  function removeSession(id: string) {
    setSessions(previous => previous.filter(s => s.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  const orientation: PlayerColor = "white";
  return <section className="observer">
    <div className="section-heading"><div><p className="eyebrow">LIVE STUDY</p><h2>Observer</h2></div><span>{sessions.filter(s => s.status !== "finished").length} / {MAX_ACTIVE_GAMES} active</span></div>
    <form className="observer-add" onSubmit={addGame}>
      <input aria-label="Chess.com game URL" value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste Chess.com game URL…" />
      <button type="button" onClick={pasteAndObserve}>Paste &amp; observe</button>
      <button className="primary" type="submit">Observe game</button>
    </form>
    {message && <p className="observer-message" role="status">{message}</p>}
    <div className="observer-layout">
      <aside className="observer-sessions">
        <h3>Sessions</h3>
        {!sessions.length && <p className="muted">Paste a game URL to start observing.</p>}
        {sessions.map(s => <div key={s.id} className={active?.id === s.id ? "observer-session selected" : "observer-session"}>
          <button onClick={() => setSelectedId(s.id)}>
            <strong>{s.headers.White || "White"} vs {s.headers.Black || "Black"}</strong>
            <small>{s.id} · {s.moveCount} plies · {s.status === "finished" ? "Finished" : s.error ? "Retrying" : "Observing"}</small>
          </button>
          <button className="session-remove" aria-label="Remove session" onClick={() => removeSession(s.id)}>×</button>
        </div>)}
      </aside>
      <div className="observer-main">
        {!active ? <div className="panel"><p className="muted">Add a game URL to see its live position and keep notes as it develops.</p></div> : <>
          <div className="observer-game-heading">
            <div><p className="eyebrow">{active.status === "finished" ? "COMPLETED" : "OBSERVING"} · {active.id}</p>
              <h3>{active.headers.White || "White"} vs {active.headers.Black || "Black"}</h3></div>
            <span>{active.moveCount} plies</span>
          </div>
          <details className="observer-diagnostics">
            <summary>Polling diagnostics · {active.pollHistory?.length ?? 0} samples · listening {formatDuration(clockNow - new Date(active.startedAt || active.lastPolledAt || Date.now()).getTime())}</summary>
            <p>
              First callback data: {active.firstDataAt ? formatDuration(new Date(active.firstDataAt).getTime() - new Date(active.startedAt || active.firstDataAt).getTime()) : "not received yet"}.
              Latest poll: {active.pollHistory?.length ? `HTTP ${active.pollHistory.at(-1)?.httpStatus ?? "—"} in ${active.pollHistory.at(-1)?.requestDurationMs ?? 0} ms` : "pending"}.
            </p>
            <div className="observer-diagnostic-history">
              {[...(active.pollHistory ?? [])].reverse().slice(0, 30).map((sample, index) => <div key={sample.tickAt + index}>
                <span>{new Date(sample.tickAt).toLocaleTimeString()}</span>
                <span>+{formatDuration(sample.elapsedMs)}</span>
                <span>{sample.httpStatus ?? "NET"}{sample.upstreamStatus !== undefined ? `/${sample.upstreamStatus}` : ""}</span>
                <span>{sample.gameAvailable ? `${sample.moveCount ?? sample.plyCount ?? "?"} plies` : sample.parserStage ? `${sample.parserStage} failed` : sample.error || "waiting"}</span>
                <span>{sample.requestDurationMs} ms{sample.upstreamDurationMs !== undefined ? ` / ${sample.upstreamDurationMs}` : ""}</span>
              </div>)}
            </div>
            <button type="button" onClick={copyDiagnostics}>Copy diagnostics</button>
          </details>
          {active.error && <div className="observer-error">
            <p>{active.error} · Retrying automatically.</p>
            {active.debugParser && <details>
              <summary>Parser input/output diagnostics</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto", fontSize: 12 }}>{active.debugParser}</pre>
            </details>}
            {active.debugPayload && <details>
              <summary>Raw Chess.com callback payload</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto", fontSize: 12 }}>{active.debugPayload}</pre>
            </details>}
          </div>}
          <div className="observer-board-layout">
            <div>
              <Board fen={replay?.positions[Math.min(ply, replay.positions.length - 1)] ?? active.fen} orientation={orientation} />
              <div className="replay-controls">
                <button onClick={() => setPly(0)}>↤</button><button onClick={() => setPly(p => Math.max(0, p - 1))}>←</button>
                <span>{ply} / {replay?.moves.length ?? 0}</span>
                <button onClick={() => setPly(p => Math.min(replay?.moves.length ?? 0, p + 1))}>→</button>
                <button onClick={() => setPly(replay?.moves.length ?? 0)}>↦</button>
              </div>
            </div>
            <div className="observer-notes">
              <h3>Position notes</h3>
              <MoveList moves={replay?.moves ?? []} active={ply} onSelect={setPly} />
              <textarea value={noteDraft} onChange={e => setNoteDraft(e.target.value)} placeholder="Observation, idea, question…" rows={4} />
              <button className="primary" disabled={!noteDraft.trim()} onClick={saveNote}>Save note at ply {ply}</button>
              <div className="observer-note-list">
                {active.notes.map(note => <article key={note.id}><small>After {note.ply} plies</small><p>{note.text}</p></article>)}
              </div>
              <p className="muted observer-storage-note">Notes are currently stored in this browser only.</p>
            </div>
          </div>
        </>}
      </div>
    </div>
  </section>;
}
