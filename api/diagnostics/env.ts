import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getEnvironmentDiagnostics } from "../../server/services/envDiagnostics.js";

export default function handler(req: VercelRequest, res: VercelResponse) {
  const supplied = req.headers["x-request-id"];
  const id = typeof supplied === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(supplied)
    ? supplied
    : randomUUID();
  res.setHeader("X-Request-Id", id);

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed.", requestId: id });
  }

  const secret = process.env.IMPORT_SECRET;
  if (!secret) {
    return res.status(503).json({
      error: "IMPORT_SECRET is not configured for this deployment.",
      code: "IMPORT_SECRET_MISSING",
      requestId: id
    });
  }

  if (req.headers.authorization !== "Bearer " + secret) {
    return res.status(401).json({
      error: "The submitted import secret did not match.",
      code: "IMPORT_SECRET_MISMATCH",
      requestId: id
    });
  }

  return res.status(200).json({
    requestId: id,
    environment: getEnvironmentDiagnostics()
  });
}
