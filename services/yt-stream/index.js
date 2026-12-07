const express = require("express");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");
const fs = require("fs");

const execFileAsync = promisify(execFile);
const app = express();
const PORT = process.env.PORT || 3001;
const API_SECRET = process.env.API_SECRET;

const COOKIES_PATH = "/app/cookies.txt";
const HAS_COOKIES = fs.existsSync(COOKIES_PATH);

if (HAS_COOKIES) console.log("[yt] cookies loaded");
else console.log("[yt] WARNING: no cookies — YouTube will likely block requests");

// ---------------------------------------------------------------------------
// youtubei.js fallback (ESM, loaded via dynamic import)
// ---------------------------------------------------------------------------
let innertube = null;
let innertubeReady = null;

function parseCookiesToString() {
  if (!HAS_COOKIES) return undefined;
  try {
    const lines = fs.readFileSync(COOKIES_PATH, "utf8").split("\n");
    const pairs = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const parts = trimmed.split("\t");
      if (parts.length >= 7) pairs.push(`${parts[5]}=${parts[6]}`);
    }
    return pairs.length > 0 ? pairs.join("; ") : undefined;
  } catch { return undefined; }
}

async function getInnertube() {
  if (innertube) return innertube;
  if (innertubeReady) return innertubeReady;

  innertubeReady = (async () => {
    const { Innertube } = await import("youtubei.js");
    const cookie = parseCookiesToString();
    const yt = await Innertube.create({ cookie });
    console.log(`[yt] innertube initialized (cookie: ${cookie ? "yes" : "no"})`);
    innertube = yt;
    innertubeReady = null;
    return yt;
  })();

  return innertubeReady;
}

async function innertubeDownload(id) {
  const yt = await getInnertube();
  const stream = await yt.download(id, { type: "audio", quality: "best" });
  const reader = stream.getReader();
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
  }
  const buffer = Buffer.concat(chunks);
  if (buffer.length === 0) throw new Error("innertube returned empty buffer");
  console.log(`[yt] innertube downloaded ${buffer.length} bytes for ${id}`);
  return { buffer, contentType: "audio/webm" };
}

// Pre-initialize innertube at startup
getInnertube().catch((e) => console.warn("[yt] innertube pre-init failed:", e.message));

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Authorization, Range");
  res.header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const urlCache = new Map();
const URL_CACHE_TTL = 30 * 60 * 1000;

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

async function extractUrl(id) {
  const cached = urlCache.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  let url;
  try {
    const baseArgs = [
      "-f", "ba/b",
      "-g",
      "--no-warnings",
      "--force-ipv4",
      "--js-runtimes", "node",
    ];
    if (HAS_COOKIES) baseArgs.push("--cookies", COOKIES_PATH);
    baseArgs.push(`https://music.youtube.com/watch?v=${id}`);

    const { stdout } = await execFileAsync("yt-dlp", baseArgs, {
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });
    url = stdout.trim();
    if (!url) throw new Error("No URL returned");
    console.log(`[yt] yt-dlp extracted for ${id}`);
  } catch (ytdlpErr) {
    console.warn(`[yt] yt-dlp extract failed for ${id}, falling back to innertube`);
    const yt = await getInnertube();
    const format = await yt.getStreamingData(id, { type: "audio", quality: "best" });
    url = await format.decipher(yt.session.player);
    if (!url) throw new Error("innertube returned no URL");
    console.log(`[yt] innertube extracted for ${id}`);
  }

  urlCache.set(id, { url, expiresAt: Date.now() + URL_CACHE_TTL });
  return url;
}

const downloadInflight = new Map();

function ytdlpDownload(id) {
  return new Promise((resolve, reject) => {
    const args = [
      "-f", "ba/b",
      "-o", "-",
      "--force-ipv4",
      "--js-runtimes", "node",
      "--no-playlist",
    ];
    if (HAS_COOKIES) args.push("--cookies", COOKIES_PATH);
    args.push(`https://music.youtube.com/watch?v=${id}`);

    const proc = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let stderr = "";

    proc.stdout.on("data", (chunk) => chunks.push(chunk));
    proc.stderr.on("data", (data) => { stderr += data.toString(); });

    proc.on("close", (code) => {
      if (code !== 0 || chunks.length === 0) {
        console.error(`[yt] yt-dlp failed for ${id} (code ${code}):`, stderr.slice(0, 300));
        return reject(new Error("yt-dlp download failed"));
      }
      const buffer = Buffer.concat(chunks);
      console.log(`[yt] yt-dlp downloaded ${buffer.length} bytes for ${id}`);
      resolve({ buffer, contentType: "audio/webm" });
    });

    proc.on("error", (e) => reject(e));
  });
}

function downloadAndCache(id) {
  if (audioCache.has(id) && Date.now() - audioCache.get(id).cachedAt < AUDIO_CACHE_TTL) {
    return Promise.resolve(audioCache.get(id));
  }
  if (downloadInflight.has(id)) return downloadInflight.get(id);

  const promise = (async () => {
    let result;
    try {
      result = await ytdlpDownload(id);
    } catch (ytdlpErr) {
      console.warn(`[yt] yt-dlp failed for ${id}, falling back to innertube`);
      result = await innertubeDownload(id);
    }
    const entry = { ...result, cachedAt: Date.now() };
    evictStaleAudio();
    audioCache.set(id, entry);
    return entry;
  })().finally(() => downloadInflight.delete(id));

  downloadInflight.set(id, promise);
  return promise;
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

app.get("/prefetch", auth, async (req, res) => {
  const ids = (req.query.ids || "").split(",").filter(Boolean).slice(0, 3);
  if (!ids.length) return res.status(400).json({ error: "Missing ids" });

  res.json({ queued: ids.length });

  for (const id of ids) {
    if (audioCache.has(id) && Date.now() - audioCache.get(id).cachedAt < AUDIO_CACHE_TTL) continue;
    try {
      await downloadAndCache(id);
    } catch (e) {
      console.warn(`[yt] prefetch download failed for ${id}:`, e.message?.slice(0, 100));
    }
  }
});

app.get("/extract", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  try {
    const url = await extractUrl(id);
    return res.json({ url });
  } catch (e) {
    console.error("[yt] extract failed:", e.message?.slice(0, 200));
    return res.status(502).json({ error: "Extraction failed" });
  }
});

app.get("/stream", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  try {
    const entry = await downloadAndCache(id);
    return serveBuffer(req, res, entry.buffer, entry.contentType);
  } catch (e) {
    console.error("[yt] stream failed:", e.message?.slice(0, 200));
    if (!res.headersSent) return res.status(502).json({ error: "Stream failed" });
  }
});

app.get("/stream/progressive", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  // Serve from cache if available
  const cached = audioCache.get(id);
  if (cached && Date.now() - cached.cachedAt < AUDIO_CACHE_TTL) {
    return serveBuffer(req, res, cached.buffer, cached.contentType);
  }

  // If another endpoint already started downloading this id, await that
  // and serve from cache once it finishes (avoids duplicate yt-dlp spawns)
  if (downloadInflight.has(id)) {
    try {
      const entry = await downloadInflight.get(id);
      return serveBuffer(req, res, entry.buffer, entry.contentType);
    } catch (e) {
      console.error("[yt] progressive inflight failed:", e.message?.slice(0, 200));
      if (!res.headersSent) return res.status(502).json({ error: "Stream failed" });
      return;
    }
  }

  // Try yt-dlp first, fall back to innertube buffered download
  try {
    await new Promise((resolve, reject) => {
      const args = [
        "-f", "ba/b",
        "-o", "-",
        "--force-ipv4",
        "--js-runtimes", "node",
        "--no-playlist",
      ];
      if (HAS_COOKIES) args.push("--cookies", COOKIES_PATH);
      args.push(`https://music.youtube.com/watch?v=${id}`);

      const proc = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] });
      const chunks = [];
      let stderr = "";
      let headersSent = false;

      proc.stdout.on("data", (chunk) => {
        if (!headersSent) {
          headersSent = true;
          res.writeHead(200, {
            "Content-Type": "audio/webm",
            "Cache-Control": "no-cache",
          });
        }
        chunks.push(chunk);
        if (!res.destroyed) res.write(chunk);
      });

      proc.stderr.on("data", (data) => { stderr += data.toString(); });

      proc.on("close", (code) => {
        if (code !== 0 || chunks.length === 0) {
          console.error(`[yt] progressive yt-dlp failed for ${id} (code ${code}):`, stderr.slice(0, 300));
          return reject(new Error("yt-dlp progressive failed"));
        }
        const buffer = Buffer.concat(chunks);
        console.log(`[yt] progressive streamed+cached ${buffer.length} bytes for ${id}`);
        evictStaleAudio();
        audioCache.set(id, { buffer, contentType: "audio/webm", cachedAt: Date.now() });
        if (!res.destroyed) res.end();
        resolve();
      });

      proc.on("error", (e) => reject(e));

      req.on("close", () => {
        if (!proc.killed) proc.kill();
      });
    });
  } catch (ytdlpErr) {
    if (res.headersSent) {
      if (!res.destroyed) res.end();
      return;
    }
    console.warn(`[yt] progressive yt-dlp failed for ${id}, falling back to innertube`);
    try {
      const result = await innertubeDownload(id);
      evictStaleAudio();
      audioCache.set(id, { ...result, cachedAt: Date.now() });
      return serveBuffer(req, res, result.buffer, result.contentType);
    } catch (innerErr) {
      console.error(`[yt] progressive innertube also failed for ${id}:`, innerErr.message?.slice(0, 200));
      if (!res.headersSent) return res.status(502).json({ error: "Stream failed" });
      if (!res.destroyed) res.end();
    }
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
  if (!transcoding) {
    const available = transcodings
      .map((t) => `${t.format?.protocol}:${t.format?.mime_type}`)
      .join(", ");
    throw new Error(`No usable transcoding (available: ${available})`);
  }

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

// ---------------------------------------------------------------------------
// Fallback: let yt-dlp fetch the SoundCloud track.
// yt-dlp keeps up with SoundCloud's client_id rotation and format changes
// (for example MP3 streams being replaced by AAC/Opus HLS), which the
// hand-written path above does not. Output is always MP3 so browsers can play it.
// ---------------------------------------------------------------------------
const scYtdlpInflight = new Map();

function scYtdlpDownload(id) {
  if (!/^\d+$/.test(id)) return Promise.reject(new Error(`Invalid track id: ${id}`));
  if (scYtdlpInflight.has(id)) return scYtdlpInflight.get(id);

  const base = `sc-${id}-${Date.now()}`;
  const outPath = `/tmp/${base}.mp3`;
  const cleanup = () => {
    for (const f of fs.readdirSync("/tmp")) {
      if (f.startsWith(base)) fs.rmSync(`/tmp/${f}`, { force: true });
    }
  };

  const promise = new Promise((resolve, reject) => {
    const args = [
      "-f", "bestaudio[acodec=mp3]/bestaudio",
      "-x", "--audio-format", "mp3", "--audio-quality", "128K",
      "--no-playlist", "--no-warnings", "--force-ipv4",
      "-o", `/tmp/${base}.%(ext)s`,
      `https://api.soundcloud.com/tracks/${id}`,
    ];
    const proc = spawn("yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timer = setTimeout(() => proc.kill("SIGKILL"), 120000);

    proc.stderr.on("data", (d) => { stderr += d.toString(); });
    proc.on("error", (e) => { clearTimeout(timer); cleanup(); reject(e); });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 || !fs.existsSync(outPath)) {
        cleanup();
        return reject(new Error(`yt-dlp exit ${code}: ${stderr.slice(-300)}`));
      }
      const buffer = fs.readFileSync(outPath);
      cleanup();
      resolve({ buffer, contentType: "audio/mpeg" });
    });
  }).finally(() => scYtdlpInflight.delete(id));

  scYtdlpInflight.set(id, promise);
  return promise;
}

// Called when the direct SoundCloud path fails, before any response bytes are sent.
async function serveScViaYtdlp(req, res, id, reason) {
  console.warn(`[sc] direct path failed for ${id} (${reason?.slice(0, 200)}), trying yt-dlp`);
  try {
    const { buffer, contentType } = await scYtdlpDownload(id);
    evictStaleSc();
    scAudioCache.set(id, { buffer, contentType, cachedAt: Date.now() });
    console.log(`[sc] yt-dlp fallback served ${buffer.length} bytes for ${id}`);
    return serveBuffer(req, res, buffer, contentType);
  } catch (e) {
    console.error(`[sc] yt-dlp fallback failed for ${id}:`, e.message?.slice(0, 300));
    return res.status(502).json({ error: "SoundCloud stream failed" });
  }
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
    return serveScViaYtdlp(req, res, id, e.message);
  }
});

app.get("/sc/stream/progressive", auth, async (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "Missing id" });

  // Serve from cache if available
  const cached = scAudioCache.get(id);
  if (cached && Date.now() - cached.cachedAt < AUDIO_CACHE_TTL) {
    return serveBuffer(req, res, cached.buffer, cached.contentType);
  }

  try {
    const clientId = await getScClientId();
    const { url: streamUrl, isHls } = await resolveScStream(id, clientId);

    if (!isHls) {
      // Progressive protocol: pipe the fetch body directly to the response
      const audioRes = await fetch(streamUrl, { headers: { Range: "bytes=0-" } });
      if (!audioRes.ok && audioRes.status !== 206) {
        throw new Error(`Audio fetch failed: ${audioRes.status}`);
      }

      const contentType = audioRes.headers.get("content-type") || "audio/mpeg";
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-cache",
      });

      const chunks = [];
      const reader = audioRes.body.getReader();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const buf = Buffer.from(value);
          chunks.push(buf);
          if (!res.destroyed) res.write(buf);
        }
      } catch (e) {
        console.error(`[sc] progressive pipe error for ${id}:`, e.message?.slice(0, 200));
      }

      // Cache the complete buffer
      if (chunks.length > 0) {
        const buffer = Buffer.concat(chunks);
        evictStaleSc();
        scAudioCache.set(id, { buffer, contentType, cachedAt: Date.now() });
        console.log(`[sc] progressive streamed+cached ${buffer.length} bytes for ${id}`);
      }

      if (!res.destroyed) res.end();
    } else {
      // HLS: fetch segments sequentially, pipe each to response as it completes
      const playlistRes = await fetch(streamUrl);
      if (!playlistRes.ok) {
        throw new Error(`HLS playlist fetch failed: ${playlistRes.status}`);
      }
      const playlist = await playlistRes.text();
      const segmentUrls = playlist.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
      if (!segmentUrls.length) {
        throw new Error("No HLS segments");
      }

      res.writeHead(200, {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-cache",
      });

      const allChunks = [];

      for (const segUrl of segmentUrls) {
        if (res.destroyed) break;
        try {
          const segRes = await fetch(segUrl.trim());
          if (!segRes.ok) {
            console.error(`[sc] HLS segment fetch failed: ${segRes.status}`);
            continue;
          }
          const segBuffer = Buffer.from(await segRes.arrayBuffer());
          allChunks.push(segBuffer);
          if (!res.destroyed) res.write(segBuffer);
        } catch (e) {
          console.error(`[sc] HLS segment error:`, e.message?.slice(0, 200));
        }
      }

      // Cache the complete buffer
      if (allChunks.length > 0) {
        const buffer = Buffer.concat(allChunks);
        evictStaleSc();
        scAudioCache.set(id, { buffer, contentType: "audio/mpeg", cachedAt: Date.now() });
        console.log(`[sc] progressive HLS streamed+cached ${buffer.length} bytes for ${id}`);
      }

      if (!res.destroyed) res.end();
    }
  } catch (e) {
    console.error("[sc] progressive stream failed:", e.message?.slice(0, 200));
    if (!res.headersSent) return serveScViaYtdlp(req, res, id, e.message);
    if (!res.destroyed) res.end();
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`yt-stream listening on :${PORT} (cookies: ${HAS_COOKIES ? "yes" : "no"})`));
