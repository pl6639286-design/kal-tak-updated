import type { IncomingMessage, ServerResponse } from "http";

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  res.statusCode = 400;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(
    JSON.stringify({
      error:
        "Direct PDF upload is unavailable on serverless hosting. Please use 'Paste PDF Link' (Google Drive or HTTPS PDF URL).",
    })
  );
}
