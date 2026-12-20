import type { VercelRequest, VercelResponse } from "@vercel/node";
import { listGames } from "../server/services/store";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  try {
    const games = await listGames();
    const { opening, eco, result, color, opponent, dateFrom, dateTo, q } = req.query;
    const filtered = games.filter(g => {
      const me = (process.env.CHESSCOM_USERNAME ?? "").toLowerCase();
      const myColor = g.white.toLowerCase() === me ? "white" : g.black.toLowerCase() === me ? "black" : "unknown";
      const other = myColor === "white" ? g.black : g.white;
      return (!opening || g.opening.toLowerCase().includes(String(opening).toLowerCase()))
        && (!eco || g.eco.toLowerCase() === String(eco).toLowerCase())
        && (!result || g.result === String(result))
        && (!color || myColor === String(color))
        && (!opponent || other.toLowerCase().includes(String(opponent).toLowerCase()))
        && (!dateFrom || g.date >= String(dateFrom))
        && (!dateTo || g.date <= String(dateTo))
        && (!q || (g.white + " " + g.black + " " + g.opening + " " + g.eco).toLowerCase().includes(String(q).toLowerCase()));
    });

    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json({ games: filtered, total: filtered.length });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "games.list", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(503).json({ error: "Game storage is currently unavailable." });
  }
}
