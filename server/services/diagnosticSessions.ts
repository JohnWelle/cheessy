import { get, put } from "@vercel/blob";
import { z } from "zod";

const REGISTRY_PATH = "diagnostics/active-games.json";
export const MAX_ACTIVE_DIAGNOSTIC_GAMES = 5;
const INACTIVE_AFTER_MS = 2 * 60 * 1000;
const MAX_WRITE_ATTEMPTS = 6;

const RegistrySchema = z.object({
  version: z.literal(1),
  games: z.array(z.object({
    gameId: z.string().regex(/^\d{1,20}$/),
    lastSeenAt: z.number().finite()
  }))
});

type ActiveGame = z.infer<typeof RegistrySchema>["games"][number];

async function readRegistry(): Promise<{ games: ActiveGame[]; etag?: string }> {
  const blob = await get(REGISTRY_PATH, { access: "public", useCache: false });
  if (!blob) return { games: [] };
  if (blob.statusCode !== 200 || !blob.stream) {
    throw new Error("The active diagnostic-game registry could not be read.");
  }

  const parsed = RegistrySchema.safeParse(JSON.parse(await new Response(blob.stream).text()));
  if (!parsed.success) throw new Error("The active diagnostic-game registry is invalid.");
  return { games: parsed.data.games, etag: blob.blob.etag };
}

export type DiagnosticGameAdmission = {
  acceptedGameIds: string[];
  rejectedGameIds: string[];
  activeGameCount: number;
  maxActiveGames: number;
};

/**
 * Atomically refreshes active game leases and admits new IDs up to the global
 * limit. Blob ETag preconditions prevent concurrent serverless invocations
 * from both admitting a sixth game.
 */
export async function admitDiagnosticGames(
  gameIds: string[],
  now = Date.now()
): Promise<DiagnosticGameAdmission> {
  const uniqueIds = [...new Set(gameIds)];
  if (uniqueIds.some(id => !/^\d{1,20}$/.test(id))) {
    throw new Error("Invalid diagnostic game ID.");
  }

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const stored = await readRegistry();
    const active = new Map(
      stored.games
        .filter(game => now - game.lastSeenAt < INACTIVE_AFTER_MS)
        .map(game => [game.gameId, game.lastSeenAt])
    );

    const acceptedGameIds = uniqueIds.filter(id => active.has(id));
    const rejectedGameIds: string[] = [];
    for (const id of uniqueIds) {
      if (active.has(id)) continue;
      if (active.size < MAX_ACTIVE_DIAGNOSTIC_GAMES) {
        active.set(id, now);
        acceptedGameIds.push(id);
      } else {
        rejectedGameIds.push(id);
      }
    }

    for (const id of acceptedGameIds) active.set(id, now);
    const games = [...active.entries()].map(([gameId, lastSeenAt]) => ({ gameId, lastSeenAt }));

    // Avoid a write for batches containing only rejected IDs.
    if (acceptedGameIds.length === 0) {
      return {
        acceptedGameIds,
        rejectedGameIds,
        activeGameCount: active.size,
        maxActiveGames: MAX_ACTIVE_DIAGNOSTIC_GAMES
      };
    }

    try {
      await put(REGISTRY_PATH, JSON.stringify({ version: 1, games }), {
        access: "public",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: Boolean(stored.etag),
        ...(stored.etag ? { ifMatch: stored.etag } : {})
      });
      return {
        acceptedGameIds,
        rejectedGameIds,
        activeGameCount: active.size,
        maxActiveGames: MAX_ACTIVE_DIAGNOSTIC_GAMES
      };
    } catch (error) {
      // A competing invocation may have changed the ETag (or created the
      // registry first). Re-read and re-evaluate rather than over-admitting.
      if (attempt === MAX_WRITE_ATTEMPTS - 1) throw error;
    }
  }

  throw new Error("Could not update the active diagnostic-game registry.");
}
