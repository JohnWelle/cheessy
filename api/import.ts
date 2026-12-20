import type { VercelRequest, VercelResponse } from "@vercel/node";
import { chessComImporter } from "../server/importers/chesscom";
import { normalizeImportedGame } from "../server/transformers/game";
import { saveGames } from "../server/services/store";
import type { Game } from "../src/types";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }

  const secret = process.env.IMPORT_SECRET;
  if (!secret || req.headers.authorization !== "Bearer " + secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const username = process.env.CHESSCOM_USERNAME;
  if (!username) return res.status(400).json({ error: "Import is not configured." });

  try {
    const imported = await chessComImporter.fetchGames(username);
    const games: Game[] = [];
    let skipped = 0;

    for (const candidate of imported) {
      const normalized = normalizeImportedGame(candidate);
      if (normalized.ok) {
        games.push(normalized.game);
      } else {
        skipped += 1;
        console.warn(JSON.stringify({
          level: "warn",
          operation: "games.normalize.skip",
          gameId: candidate.id,
          reason: normalized.reason
        }));
      }
    }

    const saved = await saveGames(games);
    return res.status(200).json({
      fetched: imported.length,
      normalized: games.length,
      saved,
      skipped
    });
  } catch (error) {
    console.error(JSON.stringify({
      level: "error",
      operation: "games.import",
      errorType: error instanceof Error ? error.name : "UnknownError"
    }));
    return res.status(500).json({ error: "Game import failed." });
  }
}
