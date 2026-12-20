import { z } from "zod";

const ChessComPlayerSchema = z.object({
  username: z.string().optional(),
  result: z.string().optional()
}).passthrough();

export const ChessComApiGameSchema = z.object({
  url: z.string().url().optional(),
  uuid: z.string().min(1).optional(),
  pgn: z.string().optional(),
  end_time: z.number().int().nonnegative().optional(),
  white: ChessComPlayerSchema.optional(),
  black: ChessComPlayerSchema.optional(),
  time_control: z.string().optional(),
  rules: z.string().optional()
}).passthrough();

export const ChessComArchiveIndexSchema = z.object({
  archives: z.array(z.string().url())
}).passthrough();

export const ChessComMonthlyArchiveSchema = z.object({
  games: z.array(z.unknown())
}).passthrough();

export type ChessComApiGame = z.infer<typeof ChessComApiGameSchema>;
