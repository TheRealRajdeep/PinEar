const express = require("express");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const app = express();
const PORT = process.env.PORT || 3001;
const API_SECRET = process.env.API_SECRET;

// In-memory URL cache (videoId → { url, expiresAt })
const urlCache = new Map();

function auth(req, res, next) {
  if (!API_SECRET) return next();
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (token !== API_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

app.get("/extract", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  const cached = urlCache.get(id);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ url: cached.url, expiresAt: cached.expiresAt });
  }

  try {
    const { stdout } = await execFileAsync(
      "yt-dlp",
      [
        "-f", "bestaudio[ext=m4a]/bestaudio",
        "-g",
        "--no-warnings",
        "--extractor-args", "youtube:player_client=mediaconnect",
        `https://music.youtube.com/watch?v=${id}`,
      ],
      { timeout: 30000 }
    );

    const url = stdout.trim();
    if (!url) return res.status(404).json({ error: "No stream found" });

    const expiresAt = Date.now() + 4 * 60 * 60 * 1000;
    urlCache.set(id, { url, expiresAt });

    // Evict expired entries periodically
    if (urlCache.size > 100) {
      const now = Date.now();
      for (const [key, val] of urlCache) {
        if (val.expiresAt < now) urlCache.delete(key);
      }
    }

    return res.json({ url, expiresAt });
  } catch (e) {
    console.error("yt-dlp failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "Extraction failed" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`yt-stream listening on :${PORT}`));
