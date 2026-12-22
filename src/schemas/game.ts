import { z } from "zod";

export const PlayerColorSchema = z.enum(["white", "black"]);
export type PlayerColor = z.infer<typeof PlayerColorSchema>;

export const GameSchema = z.object({
  id: z.string().min(1),
  sourceGameId: z.string().min(1).optional(),
  source: z.string().min(1),
  date: z.string(),
  white: z.string().min(1),
  black: z.string().min(1),
  result: z.enum(["1-0", "0-1", "1/2-1/2", "*"]),
  opening: z.string(),
  eco: z.string(),
  timeControl: z.string(),
  pgn: z.string().min(1)
}).strict();

export type Game = z.infer<typeof GameSchema>;
