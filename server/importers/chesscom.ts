import type { GameImporter, ImportedGame } from "./types";

type ChessComGame = {
  url?: string; uuid?: string; pgn?: string; end_time?: number;
  white?: { username?: string; result?: string };
  black?: { username?: string; result?: string };
  time_control?: string; rules?: string;
};
function header(pgn: string, name: string): string {
  return pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`, "i"))?.[1] ?? "";
}
export const chessComImporter: GameImporter = {
  source: "chesscom",
  async fetchGames(username, since) {
    const indexUrl = `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games/archives`;
    const indexResponse = await fetch(indexUrl, { headers: { "User-Agent": "CHEESSY personal chess library" } });
    if (!indexResponse.ok) throw new Error(`Chess.com archive index failed: ${indexResponse.status}`);
    const index = await indexResponse.json() as { archives: string[] };
    const minMonth = since ? `${since.getUTCFullYear()}/${String(since.getUTCMonth()+1).padStart(2,"0")}` : "";
    const archives = index.archives.filter(url => !minMonth || url.slice(-7).replace("/", "/") >= minMonth);
    const out: ImportedGame[] = [];
    for (const url of archives) {
      const response = await fetch(url, { headers: { "User-Agent": "CHEESSY personal chess library" } });
      if (!response.ok) continue;
      const body = await response.json() as { games?: ChessComGame[] };
      for (const g of body.games ?? []) {
        if (!g.pgn || !g.uuid) continue;
        const pgn = g.pgn;
        const white = g.white?.username ?? header(pgn, "White");
        const black = g.black?.username ?? header(pgn, "Black");
        const date = header(pgn, "Date") || (g.end_time ? new Date(g.end_time*1000).toISOString().slice(0,10).replaceAll("-",".") : "");
        out.push({
          id: `chesscom-${g.uuid}`, source: "chesscom", date,
          white, black, result: header(pgn,"Result") || "*",
          eco: header(pgn,"ECO"), opening: header(pgn,"Opening"),
          timeControl: header(pgn,"TimeControl") || g.time_control || "", pgn
        });
      }
    }
    return out;
  }
};
