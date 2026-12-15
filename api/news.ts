import type { IncomingMessage, ServerResponse } from "http";
import { getNewsPayload } from "../lib/newsServices.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/api/news", "http://localhost");
  const lang = url.searchParams.get("lang") || "en";
  const category = url.searchParams.get("category") || "All News";
  const q = url.searchParams.get("q") || "";

  try {
    const payload = await getNewsPayload(lang, category, q);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    res.end(JSON.stringify(payload));
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ articles: [], provider: "fallback" }));
  }
}
