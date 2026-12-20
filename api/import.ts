import type { VercelRequest, VercelResponse } from "@vercel/node";
import { chessComImporter } from "../server/importers/chesscom";
import { saveGames } from "../server/services/store";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }

  const secret = process.env.IMPORT_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const username = process.env.CHESSCOM_USERNAME;
  if (!username) return res.status(400).json({ error: "Import is not configured." });

  try {
    const games = await chessComImporter.fetchGames(username);
    const saved = await saveGames(games);
    return res.status(200).json({ fetched: games.length, saved });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "games.import", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(500).json({ error: "Game import failed." });
  }
}
