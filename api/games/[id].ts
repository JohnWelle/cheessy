import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getGame } from "../../server/services/store.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) return res.status(400).json({ error: "A game ID is required." });

  try {
    const game = await getGame(id);
    if (!game) return res.status(404).json({ error: "Game not found" });
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json(game);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "games.get", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(503).json({ error: "Game storage is currently unavailable." });
  }
}
