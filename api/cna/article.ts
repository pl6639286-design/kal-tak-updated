import type { IncomingMessage, ServerResponse } from "http";
import { getCnaArticlePayload } from "../../lib/newsServices.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/api/cna/article", "http://localhost");
  const targetUrl = url.searchParams.get("url") || "";

  const result = await getCnaArticlePayload(targetUrl);
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(result.body));
}
