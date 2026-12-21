import { z } from "zod";

export const MarkColorSchema = z.enum(["lime", "red", "blue", "yellow"]);
export type MarkColor = z.infer<typeof MarkColorSchema>;

const SquareSchema = z.string().regex(/^[a-h][1-8]$/);
export const BoardMarkSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("arrow"),
    from: SquareSchema,
    to: SquareSchema,
    color: MarkColorSchema
  }).strict(),
  z.object({
    type: z.literal("highlight"),
    from: SquareSchema,
    color: MarkColorSchema
  }).strict()
]);
export type BoardMark = z.infer<typeof BoardMarkSchema>;

export const GameAnnotationsSchema = z.record(
  z.string().regex(/^\d+$/),
  z.array(BoardMarkSchema)
);
