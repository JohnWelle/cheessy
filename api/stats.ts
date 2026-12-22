import type { VercelRequest, VercelResponse } from "@vercel/node";
import { listGames } from "../server/services/store.js";

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const games = await listGames();
    const username = (process.env.CHESSCOM_USERNAME ?? "").toLowerCase();
    let wins = 0, losses = 0, draws = 0;
    for (const g of games) {
      const whiteMe = g.white.toLowerCase() === username;
      if (g.result === "1/2-1/2") draws++;
      else if ((g.result === "1-0" && whiteMe) || (g.result === "0-1" && !whiteMe)) wins++;
      else if (g.result !== "*") losses++;
    }
    const byOpening = Object.entries(games.reduce<Record<string, number>>((a, g) => {
      const key = g.opening || g.eco || "Unknown";
      a[key] = (a[key] || 0) + 1;
      return a;
    }, {})).map(([opening, count]) => ({ opening, count })).sort((a, b) => b.count - a.count);
    return res.status(200).json({ total: games.length, wins, losses, draws, winRate: games.length ? wins / games.length : 0, byOpening });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "stats.get", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(503).json({ error: "Game storage is currently unavailable." });
  }
}
