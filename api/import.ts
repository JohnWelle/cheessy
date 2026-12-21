import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { chessComImporter } from "../server/importers/chesscom.js";
import { normalizeImportedGame } from "../server/transformers/game.js";
import { saveGames } from "../server/services/store.js";
import type { Game } from "../src/types.js";
import { getEnvironmentDiagnostics } from "../server/services/envDiagnostics.js";

function requestId(req: VercelRequest): string {
  const supplied = req.headers["x-request-id"];
  return typeof supplied === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(supplied) ? supplied : randomUUID();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = requestId(req);
  res.setHeader("X-Request-Id", id);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed.", requestId: id });
  }

  const secret = process.env.IMPORT_SECRET;
  if (!secret) {
    console.warn(JSON.stringify({ level: "warn", operation: "games.import.reject", requestId: id, reason: "missing_secret" }));
    return res.status(503).json({ error: "IMPORT_SECRET is not configured for this deployment.", code: "IMPORT_SECRET_MISSING", requestId: id });
  }
  const authorization = req.headers.authorization;
  const submittedSecret = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;
  const secretMatches = authorization === "Bearer " + secret;

  if (!secretMatches) {
    // Temporary diagnostics: never log either complete secret.
    console.warn(JSON.stringify({
      level: "warn",
      operation: "games.import.reject",
      requestId: id,
      reason: "unauthorized",
      configuredSecretLength: secret.length,
      configuredSecretSuffix: secret.slice(-5),
      authorizationHeaderPresent: typeof authorization === "string",
      authorizationHeaderLength: typeof authorization === "string" ? authorization.length : null,
      submittedSecretLength: submittedSecret?.length ?? null,
      submittedSecretSuffix: submittedSecret?.slice(-5) ?? null,
      bearerPrefixPresent: submittedSecret !== null,
      secretMatches
    }));
    return res.status(401).json({ error: "The submitted import secret did not match.", code: "IMPORT_SECRET_MISMATCH", requestId: id });
  }

  const username = process.env.CHESSCOM_USERNAME;
  if (!username) return res.status(400).json({ error: "Import is not configured: Chess.com username is missing.", requestId: id });

  let stage = "chesscom_fetch";
  try {
    console.info(JSON.stringify({
      level: "info",
      operation: "games.import.environment",
      requestId: id,
      environment: getEnvironmentDiagnostics()
    }));
    const imported = await chessComImporter.fetchGames(username);
    const games: Game[] = [];
    let skipped = 0;
    stage = "normalization";

    for (const candidate of imported) {
      const normalized = normalizeImportedGame(candidate);
      if (normalized.ok) {
        games.push(normalized.game);
      } else {
        skipped += 1;
        console.warn(JSON.stringify({
          level: "warn",
          operation: "games.normalize.skip",
          requestId: id,
          gameId: candidate.id,
          reason: normalized.reason
        }));
      }
    }

    stage = "blob_write";
    const saved = await saveGames(games);
    console.info(JSON.stringify({
      level: "info",
      operation: "games.import.complete",
      requestId: id,
      fetched: imported.length,
      normalized: games.length,
      saved,
      skipped
    }));
    return res.status(200).json({
      requestId: id,
      fetched: imported.length,
      normalized: games.length,
      saved,
      skipped
    });
  } catch (error) {
    console.error(JSON.stringify({
      level: "error",
      operation: "games.import",
      requestId: id,
      stage,
      errorType: error instanceof Error ? error.name : "UnknownError"
    }));
    return res.status(500).json({ error: "Game import failed.", stage, requestId: id });
  }
}
