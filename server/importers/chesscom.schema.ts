import { z } from "zod";

const ChessComArchiveUrlSchema = z.string().url().refine(value => {
  const url = new URL(value);
  return url.protocol === "https:"
    && url.hostname === "api.chess.com"
    && /\/games\/\d{4}\/\d{2}\/?$/.test(url.pathname);
}, "Expected a Chess.com monthly archive URL");

export const ChessComApiGameSchema = z.object({
  // These upstream metadata fields are deliberately loose: malformed optional
  // metadata must not discard an otherwise usable PGN record.
  url: z.unknown().optional(),
  uuid: z.unknown().optional(),
  pgn: z.string().optional(),
  end_time: z.unknown().optional(),
  white: z.unknown().optional(),
  black: z.unknown().optional(),
  time_control: z.unknown().optional(),
  rules: z.unknown().optional()
}).passthrough();

export const ChessComArchiveIndexSchema = z.object({
  archives: z.array(ChessComArchiveUrlSchema)
}).passthrough();

export const ChessComMonthlyArchiveSchema = z.object({
  games: z.array(z.unknown())
}).passthrough();

export type ChessComApiGame = z.infer<typeof ChessComApiGameSchema>;
