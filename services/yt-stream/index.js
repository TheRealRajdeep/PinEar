const express = require("express");
const ytdl = require("@distube/ytdl-core");

const app = express();
const PORT = process.env.PORT || 3001;
const API_SECRET = process.env.API_SECRET;

// Parse Netscape cookies.txt format into ytdl-core cookie objects
function parseCookies(raw) {
  return raw
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((line) => {
      const parts = line.split("\t");
      if (parts.length < 7) return null;
      return {
        domain: parts[0],
        httpOnly: parts[0].startsWith("#HttpOnly_"),
        path: parts[2],
        secure: parts[3] === "TRUE",
        expires: parseInt(parts[4], 10) || undefined,
        name: parts[5],
        value: parts[6],
      };
    })
    .filter(Boolean);
}

let agent = null;
if (process.env.YT_COOKIES) {
  try {
    const cookies = parseCookies(process.env.YT_COOKIES);
    agent = ytdl.createAgent(cookies);
    console.log(`[yt] loaded ${cookies.length} cookies`);
  } catch (e) {
    console.error("[yt] failed to parse cookies:", e.message);
  }
}

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Authorization, Range");
  res.header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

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

async function getAudioStream(id) {
  const url = `https://music.youtube.com/watch?v=${id}`;
  const opts = agent ? { agent } : {};

  const info = await ytdl.getInfo(url, opts);

  console.log(`[yt] formats for ${id}: ${info.formats.length} total, types: ${[...new Set(info.formats.map((f) => f.mimeType?.split(";")[0]))].join(", ")}`);

  let format;
  try {
    format = ytdl.chooseFormat(info.formats, { quality: "highestaudio", filter: "audioonly" });
  } catch {
    try {
      format = ytdl.chooseFormat(info.formats, { quality: "highestaudio" });
    } catch {
      format = info.formats.find((f) => f.hasAudio);
    }
  }

  if (!format) throw new Error("No audio format found");

  console.log(`[yt] picked ${format.mimeType} bitrate=${format.audioBitrate} hasVideo=${format.hasVideo} for ${id}`);

  const audioRes = await fetch(format.url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(30000),
  });

  if (!audioRes.ok) throw new Error(`Audio fetch failed: ${audioRes.status}`);

  const buffer = Buffer.from(await audioRes.arrayBuffer());
  console.log(`[yt] fetched ${buffer.length} bytes for ${id}`);

  if (buffer.length === 0) throw new Error("Empty audio response");

  const contentType = format.mimeType?.split(";")[0] || "audio/mp4";
  return { buffer, contentType };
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

function serveBuffer(req, res, buffer, contentType) {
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
}

app.get("/extract", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  try {
    const url = `https://music.youtube.com/watch?v=${id}`;
    const opts = agent ? { agent } : {};
    const info = await ytdl.getInfo(url, opts);
    const format = ytdl.chooseFormat(info.formats, { quality: "highestaudio", filter: "audioonly" });
    return res.json({ url: format.url });
  } catch (e) {
    console.error("[yt] extract failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "Extraction failed" });
  }
});

app.get("/stream", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  const cached = audioCache.get(id);
  if (cached && Date.now() - cached.cachedAt < AUDIO_CACHE_TTL) {
    return serveBuffer(req, res, cached.buffer, cached.contentType);
  }

  try {
    const { buffer, contentType } = await getAudioStream(id);

    evictStaleAudio();
    audioCache.set(id, { buffer, contentType, cachedAt: Date.now() });

    return serveBuffer(req, res, buffer, contentType);
  } catch (e) {
    console.error("[yt] stream failed:", e.message?.slice(0, 200));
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
    return serveBuffer(req, res, cached.buffer, cached.contentType);
  }

  try {
    const clientId = await getScClientId();
    const { url: streamUrl, isHls } = await resolveScStream(id, clientId);
    const { buffer, contentType } = await fetchScAudio(streamUrl, isHls);

    evictStaleSc();
    scAudioCache.set(id, { buffer, contentType, cachedAt: Date.now() });

    return serveBuffer(req, res, buffer, contentType);
  } catch (e) {
    console.error("[sc] stream failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "SoundCloud stream failed" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`yt-stream listening on :${PORT} (cookies: ${agent ? "yes" : "no"})`));
