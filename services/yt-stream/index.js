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

const PLAYER_CLIENTS = ["mediaconnect", "android_creator", "android_music", "web_music", "ios", "ios_music"];

async function tryExtract(id, playerClient) {
  const { stdout } = await execFileAsync(
    "yt-dlp",
    [
      "-f", "bestaudio[ext=m4a]/bestaudio/bestaudio[acodec=opus]/bestaudio",
      "-g",
      "--no-warnings",
      "--force-ipv4",
      "--extractor-args", `youtube:player_client=${playerClient}`,
      `https://music.youtube.com/watch?v=${id}`,
    ],
    { timeout: 30000 }
  );
  return stdout.trim() || null;
}

async function tryExtractJson(id) {
  const { stdout } = await execFileAsync(
    "yt-dlp",
    [
      "-f", "bestaudio",
      "-j",
      "--no-warnings",
      "--force-ipv4",
      `https://music.youtube.com/watch?v=${id}`,
    ],
    { timeout: 30000 }
  );
  const info = JSON.parse(stdout);
  return info.url || null;
}

async function extractUrl(id) {
  const cached = urlCache.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  let url = null;

  for (const client of PLAYER_CLIENTS) {
    try {
      url = await tryExtract(id, client);
      if (url) {
        console.log(`[yt] extracted with ${client} for ${id}`);
        break;
      }
    } catch (e) {
      console.warn(`[yt] ${client} failed for ${id}:`, e.stderr?.slice(0, 300) || e.message?.slice(0, 300));
    }
  }

  if (!url) {
    try {
      url = await tryExtractJson(id);
      if (url) console.log(`[yt] extracted via json fallback for ${id}`);
    } catch (e) {
      console.warn(`[yt] json fallback failed for ${id}:`, e.stderr?.slice(0, 300) || e.message?.slice(0, 300));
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

// ---------------------------------------------------------------------------
// SoundCloud support
// ---------------------------------------------------------------------------
const SC_API = "https://api-v2.soundcloud.com";
const FALLBACK_SC_CLIENT_ID = "89n1uhMENQOJPcBqZii6idmfiCzReibQ";
let scClientId = null;
let scClientIdExpiry = 0;
let scInflight = null;

async function scrapeScClientId() {
  const pageRes = await fetch("https://soundcloud.com/", {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" },
  });
  const html = await pageRes.text();
  const scriptUrls = html.match(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^\s"]+\.js/g);
  if (!scriptUrls) throw new Error("Could not find SoundCloud script URLs");

  for (const url of scriptUrls.slice(-5)) {
    const scriptRes = await fetch(url);
    const js = await scriptRes.text();
    const match = js.match(/client_id:"([a-zA-Z0-9]+)"/);
    if (match) return match[1];
  }
  throw new Error("Could not extract SoundCloud client_id");
}

async function getScClientId() {
  if (scClientId && Date.now() < scClientIdExpiry) return scClientId;
  if (scInflight) return scInflight;

  scInflight = (async () => {
    if (process.env.SOUNDCLOUD_CLIENT_ID) return process.env.SOUNDCLOUD_CLIENT_ID;
    try {
      return await scrapeScClientId();
    } catch (e) {
      console.warn("[sc] scrape failed, using fallback:", e.message);
      return FALLBACK_SC_CLIENT_ID;
    }
  })().then((id) => {
    scClientId = id;
    scClientIdExpiry = Date.now() + 60 * 60 * 1000;
    scInflight = null;
    return id;
  }).catch((e) => {
    scInflight = null;
    throw e;
  });

  return scInflight;
}

const scAudioCache = new Map();

function evictStaleSc() {
  const now = Date.now();
  for (const [key, entry] of scAudioCache) {
    if (now - entry.cachedAt > AUDIO_CACHE_TTL) scAudioCache.delete(key);
  }
  if (scAudioCache.size > MAX_AUDIO_ENTRIES) {
    const oldest = [...scAudioCache.entries()].sort((a, b) => a[1].cachedAt - b[1].cachedAt);
    for (let i = 0; i < oldest.length - MAX_AUDIO_ENTRIES; i++) {
      scAudioCache.delete(oldest[i][0]);
    }
  }
}

async function resolveScStream(trackId, clientId) {
  const res = await fetch(`${SC_API}/tracks/${trackId}?client_id=${clientId}`);
  if (!res.ok) throw new Error(`SC track fetch: ${res.status}`);

  const track = await res.json();
  const transcodings = track.media?.transcodings;
  if (!transcodings?.length) throw new Error("No transcodings");

  const progressive = transcodings.find((t) => t.format.protocol === "progressive");
  const hls = transcodings.find(
    (t) => t.format.protocol === "hls" && t.format.mime_type.includes("mpeg")
  );
  const transcoding = progressive || hls;
  if (!transcoding) throw new Error("No usable transcoding");

  const streamRes = await fetch(`${transcoding.url}?client_id=${clientId}`);
  if (!streamRes.ok) throw new Error(`SC stream resolve: ${streamRes.status}`);

  const streamData = await streamRes.json();
  return { url: streamData.url, isHls: !progressive && !!hls };
}

async function fetchScAudio(streamUrl, isHls) {
  if (!isHls) {
    const audioRes = await fetch(streamUrl, { headers: { Range: "bytes=0-" } });
    if (!audioRes.ok && audioRes.status !== 206) throw new Error("Audio fetch failed");
    return {
      buffer: Buffer.from(await audioRes.arrayBuffer()),
      contentType: audioRes.headers.get("content-type") || "audio/mpeg",
    };
  }

  const playlistRes = await fetch(streamUrl);
  if (!playlistRes.ok) throw new Error("HLS playlist fetch failed");
  const playlist = await playlistRes.text();
  const segmentUrls = playlist.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  if (!segmentUrls.length) throw new Error("No HLS segments");

  const segments = await Promise.all(
    segmentUrls.map(async (url) => {
      const res = await fetch(url.trim());
      if (!res.ok) throw new Error(`Segment fetch: ${res.status}`);
      return res.arrayBuffer();
    })
  );

  const totalLen = segments.reduce((s, seg) => s + seg.byteLength, 0);
  const combined = new Uint8Array(totalLen);
  let off = 0;
  for (const seg of segments) {
    combined.set(new Uint8Array(seg), off);
    off += seg.byteLength;
  }

  return { buffer: Buffer.from(combined), contentType: "audio/mpeg" };
}

app.get("/sc/stream", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  const cached = scAudioCache.get(id);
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
    const clientId = await getScClientId();
    const { url: streamUrl, isHls } = await resolveScStream(id, clientId);
    const { buffer, contentType } = await fetchScAudio(streamUrl, isHls);

    evictStaleSc();
    scAudioCache.set(id, { buffer, contentType, cachedAt: Date.now() });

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
    console.error("[sc] stream failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "SoundCloud stream failed" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`yt-stream listening on :${PORT}`));
