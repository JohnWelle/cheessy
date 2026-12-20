import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getAnnotations, putAnnotations } from "../../server/services/store.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = String(req.query.id);
  try {
    if (req.method === "GET") return res.status(200).json(await getAnnotations(id));
    if (req.method === "PUT") {
      await putAnnotations(id, req.body);
      return res.status(200).json({ ok: true });
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).end();
  } catch (error) {
    console.error(JSON.stringify({ level: "error", operation: "annotations.access", errorType: error instanceof Error ? error.name : "UnknownError" }));
    return res.status(503).json({ error: "Annotation storage is currently unavailable." });
  }
}
