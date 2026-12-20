import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getGame } from "../../server/services/store";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const game = await getGame(String(req.query.id));
    if (!game) return res.status(404).json({ error: "Game not found" });
    return res.status(200).json(game);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "games.get", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(503).json({ error: "Game storage is currently unavailable." });
  }
}
