import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  getCnaArticlePayload,
  getCnaFeedPayload,
  getNewsPayload,
  getYoutubeLivePayload,
  sanitizeText,
} from "./lib/newsServices.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ADMIN_OWNER_EMAIL = "pl6639286@gmail.com";
const EPAPER_UPLOAD_DIR = path.resolve(__dirname, "uploads", "epaper");
const MAX_PDF_BYTES = 15 * 1024 * 1024;

function loadFirebaseApiKey(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, "firebase-applet-config.json"), "utf8");
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "";
  } catch {
    return "";
  }
}

async function verifyAdminIdToken(
  authHeader: string | undefined
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Authentication token required." };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: "Invalid authentication token." };
  }
  const apiKey = loadFirebaseApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: "Firebase configuration missing on server." };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: "Invalid or expired Firebase session." };
    }
    const rawLookup = await lookupRes.text();
    let payload: {
      users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    try {
      payload = JSON.parse(rawLookup) as {
        users?: Array<{ email?: string; emailVerified?: boolean; disabled?: boolean }>;
      };
    } catch {
      return { ok: false, status: 502, error: "Invalid authentication response from Firebase." };
    }
    const account = payload.users?.[0];
    if (!account || account.disabled) {
      return { ok: false, status: 401, error: "User account not found." };
    }
    if (
      !account.emailVerified ||
      typeof account.email !== "string" ||
      account.email.toLowerCase() !== ADMIN_OWNER_EMAIL
    ) {
      return { ok: false, status: 403, error: "Access restricted to verified site owner." };
    }
    return { ok: true, email: account.email.toLowerCase() };
  } catch {
    return { ok: false, status: 502, error: "Unable to verify authentication session." };
  }
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);

  app.get("/api/news", async (req, res) => {
    const rawLang = typeof req.query.lang === "string" ? req.query.lang : "en";
    const rawCategory =
      typeof req.query.category === "string" ? req.query.category : "All News";
    const rawQ = typeof req.query.q === "string" ? req.query.q : "";
    const payload = await getNewsPayload(rawLang, rawCategory, rawQ);
    res.json(payload);
  });

  app.post(
    "/api/admin/epaper-upload",
    express.raw({ type: "application/pdf", limit: "15mb" }),
    async (req, res) => {
      const verification = await verifyAdminIdToken(req.headers.authorization);
      if (!verification.ok) {
        res.status(verification.status).json({ error: verification.error });
        return;
      }

      const fileBuffer = req.body;
      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length < 8) {
        res.status(400).json({ error: "Please upload a valid PDF file." });
        return;
      }
      if (fileBuffer.length > MAX_PDF_BYTES) {
        res.status(413).json({ error: "PDF exceeds the 15 MB limit." });
        return;
      }
      if (fileBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
        res.status(400).json({ error: "Uploaded file is not a valid PDF document." });
        return;
      }

      const rawHeaderName =
        typeof req.headers["x-file-name"] === "string" ? req.headers["x-file-name"] : "epaper.pdf";
      let decodedName = rawHeaderName;
      try {
        decodedName = decodeURIComponent(rawHeaderName);
      } catch {
        decodedName = rawHeaderName;
      }
      const cleanBase =
        sanitizeText(decodedName.replace(/\.pdf$/i, ""), 80)
          .replace(/[^a-zA-Z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "") || "kal-tak-epaper";
      const safeFileName = `${cleanBase}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.pdf`;

      if (!/^[a-zA-Z0-9_-]+\.pdf$/.test(safeFileName)) {
        res.status(400).json({ error: "Invalid filename." });
        return;
      }

      fs.mkdirSync(EPAPER_UPLOAD_DIR, { recursive: true });
      const targetPath = path.resolve(EPAPER_UPLOAD_DIR, safeFileName);
      if (!targetPath.startsWith(EPAPER_UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: "Invalid upload destination." });
        return;
      }

      fs.writeFileSync(targetPath, fileBuffer);

      try {
        const existingFiles = fs
          .readdirSync(EPAPER_UPLOAD_DIR)
          .filter((name) => /^[a-zA-Z0-9_-]+\.pdf$/.test(name))
          .map((name) => {
            const full = path.join(EPAPER_UPLOAD_DIR, name);
            return { name, full, mtimeMs: fs.statSync(full).mtimeMs };
          })
          .sort((a, b) => b.mtimeMs - a.mtimeMs);
        for (const stale of existingFiles.slice(10)) {
          fs.unlinkSync(stale.full);
        }
      } catch {
        // Non-fatal cleanup
      }

      res.json({
        pdfUrl: `/api/epaper/file/${safeFileName}`,
        fileName: `${cleanBase}.pdf`,
        sizeBytes: fileBuffer.length,
      });
    }
  );

  app.get("/api/epaper/file/:filename", (req, res) => {
    const filename = typeof req.params.filename === "string" ? req.params.filename : "";
    if (!/^[a-zA-Z0-9_-]+\.pdf$/.test(filename)) {
      res.status(400).json({ error: "Invalid PDF filename." });
      return;
    }
    const targetPath = path.resolve(EPAPER_UPLOAD_DIR, filename);
    if (!targetPath.startsWith(EPAPER_UPLOAD_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: "E-Paper PDF not found." });
      return;
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(targetPath);
  });

  app.get("/api/youtube-live", async (_req, res) => {
    const payload = await getYoutubeLivePayload();
    res.json(payload);
  });

  app.get("/api/cna/feed", async (req, res) => {
    const requestedSection =
      typeof req.query.section === "string" ? req.query.section : "All";
    const result = await getCnaFeedPayload(requestedSection);
    res.status(result.status).json(result.body);
  });

  app.get("/api/cna/article", async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    const result = await getCnaArticlePayload(rawUrl);
    res.status(result.status).json(result.body);
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use(
    "/api",
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("API error:", err instanceof Error ? err.message : err);
      res.status(500).json({ error: "Unexpected server error." });
    }
  );

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    const indexHtml = path.join(distDir, "index.html");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send("Build artifacts not found. Run npm run build.");
      }
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Kal Tak server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
