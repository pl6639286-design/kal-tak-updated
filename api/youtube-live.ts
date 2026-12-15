import type { IncomingMessage, ServerResponse } from "http";
import { getYoutubeLivePayload } from "../lib/newsServices.ts";

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  try {
    const payload = await getYoutubeLivePayload();
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    res.end(JSON.stringify(payload));
  } catch {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "YouTube live status unavailable." }));
  }
}
