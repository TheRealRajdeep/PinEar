const express = require("express");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);
const app = express();
const PORT = process.env.PORT || 3001;
const API_SECRET = process.env.API_SECRET;

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Authorization, Range");
  res.header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// In-memory URL cache (videoId → { url, expiresAt })
const urlCache = new Map();

// In-memory audio buffer cache (videoId → { buffer, contentType, cachedAt })
const audioCache = new Map();
const AUDIO_CACHE_TTL = 10 * 60 * 1000;
const MAX_AUDIO_ENTRIES = 15;

function auth(req, res, next) {
  if (!API_SECRET) return next();
  const token = req.headers.authorization?.replace("Bearer ", "") || req.query.token;
  if (token !== API_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

const PLAYER_CLIENTS = ["mediaconnect", "web", "android_creator", "ios"];

async function tryExtract(id, playerClient) {
  const { stdout } = await execFileAsync(
    "yt-dlp",
    [
      "-f", "bestaudio[ext=m4a]/bestaudio",
      "-g",
      "--no-warnings",
      "--extractor-args", `youtube:player_client=${playerClient}`,
      `https://music.youtube.com/watch?v=${id}`,
    ],
    { timeout: 30000 }
  );
  return stdout.trim() || null;
}

async function extractUrl(id) {
  const cached = urlCache.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  let url = null;
  for (const client of PLAYER_CLIENTS) {
    try {
      url = await tryExtract(id, client);
      if (url) break;
    } catch (e) {
      console.warn(`yt-dlp failed with ${client}:`, e.message?.slice(0, 120));
    }
  }

  if (!url) return null;

  urlCache.set(id, { url, expiresAt: Date.now() + 4 * 60 * 60 * 1000 });

  if (urlCache.size > 100) {
    const now = Date.now();
    for (const [key, val] of urlCache) {
      if (val.expiresAt < now) urlCache.delete(key);
    }
  }

  return url;
}

function evictStaleAudio() {
  const now = Date.now();
  for (const [key, entry] of audioCache) {
    if (now - entry.cachedAt > AUDIO_CACHE_TTL) audioCache.delete(key);
  }
  if (audioCache.size > MAX_AUDIO_ENTRIES) {
    const oldest = [...audioCache.entries()].sort((a, b) => a[1].cachedAt - b[1].cachedAt);
    for (let i = 0; i < oldest.length - MAX_AUDIO_ENTRIES; i++) {
      audioCache.delete(oldest[i][0]);
    }
  }
}

app.get("/extract", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  try {
    const url = await extractUrl(id);
    if (!url) return res.status(404).json({ error: "No stream found" });
    return res.json({ url, expiresAt: Date.now() + 4 * 60 * 60 * 1000 });
  } catch (e) {
    console.error("yt-dlp failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "Extraction failed" });
  }
});

app.get("/stream", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  const cached = audioCache.get(id);
  if (cached && Date.now() - cached.cachedAt < AUDIO_CACHE_TTL) {
    const total = cached.buffer.length;
    const range = req.headers.range;

    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : total - 1;
        res.writeHead(206, {
          "Content-Type": cached.contentType,
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": end - start + 1,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=600",
        });
        return res.end(cached.buffer.subarray(start, end + 1));
      }
    }

    res.writeHead(200, {
      "Content-Type": cached.contentType,
      "Content-Length": total,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=600",
    });
    return res.end(cached.buffer);
  }

  try {
    const url = await extractUrl(id);
    if (!url) return res.status(404).json({ error: "No stream found" });

    const audioRes = await fetch(url, { headers: { Range: "bytes=0-" } });
    if (!audioRes.ok && audioRes.status !== 206) {
      return res.status(502).json({ error: "Audio fetch failed" });
    }

    const arrayBuffer = await audioRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = audioRes.headers.get("content-type") || "audio/mp4";

    evictStaleAudio();
    audioCache.set(id, { buffer, contentType, cachedAt: Date.now() });

    const total = buffer.length;
    const range = req.headers.range;

    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : total - 1;
        res.writeHead(206, {
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": end - start + 1,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=600",
        });
        return res.end(buffer.subarray(start, end + 1));
      }
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": total,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=600",
    });
    return res.end(buffer);
  } catch (e) {
    console.error("stream failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "Stream failed" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`yt-stream listening on :${PORT}`));
