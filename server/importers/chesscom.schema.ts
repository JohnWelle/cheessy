import { z } from "zod";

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
  archives: z.array(z.string().url())
}).passthrough();

export const ChessComMonthlyArchiveSchema = z.object({
  games: z.array(z.unknown())
}).passthrough();

export type ChessComApiGame = z.infer<typeof ChessComApiGameSchema>;
