import { chessComImporter } from "../server/importers/chesscom";
import { saveGames } from "../server/services/store";

const sources = (process.env.IMPORT_SOURCES ?? "chesscom").split(",").map(x => x.trim().toLowerCase());
const username = process.env.CHESSCOM_USERNAME;
if (sources.includes("chesscom") && !username) throw new Error("Set CHESSCOM_USERNAME.");
if (sources.includes("chesscom")) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - Number(process.env.IMPORT_LOOKBACK_MONTHS ?? 2));
  const games = await chessComImporter.fetchGames(username!, since);
  const saved = await saveGames(games);
  console.log(`Fetched ${games.length} Chess.com games; saved ${saved}.`);
}
