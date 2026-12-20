import type { Game } from "../src/types";
import { chessComImporter } from "../server/importers/chesscom";
import { normalizeImportedGame } from "../server/transformers/game";
import { saveGames } from "../server/services/store";

const sources = (process.env.IMPORT_SOURCES ?? "chesscom").split(",").map(x => x.trim().toLowerCase());
const username = process.env.CHESSCOM_USERNAME;
if (sources.includes("chesscom") && !username) throw new Error("Set CHESSCOM_USERNAME.");
if (sources.includes("chesscom")) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - Number(process.env.IMPORT_LOOKBACK_MONTHS ?? 2));
  const imported = await chessComImporter.fetchGames(username!, since);
  const games: Game[] = [];
  let skipped = 0;

  for (const candidate of imported) {
    const normalized = normalizeImportedGame(candidate);
    if (normalized.ok) games.push(normalized.game);
    else skipped += 1;
  }

  const saved = await saveGames(games);
  console.log("Fetched " + imported.length + " Chess.com games; normalized "
    + games.length + "; saved " + saved + "; skipped " + skipped + ".");
}
