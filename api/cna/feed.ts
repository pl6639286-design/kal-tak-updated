import type { IncomingMessage, ServerResponse } from "http";
import { getCnaFeedPayload } from "../../lib/newsServices.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/api/cna/feed", "http://localhost");
  const section = url.searchParams.get("section") || "All";

  const result = await getCnaFeedPayload(section);
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (result.status === 200) {
    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
  }
  res.end(JSON.stringify(result.body));
}
