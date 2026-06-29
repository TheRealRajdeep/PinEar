import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getStreamUrl, type PlatformName, type StreamInfo } from "@/server/music";
import { cacheGet, TTL } from "@/lib/redis";

const VALID_PLATFORMS: PlatformName[] = ["SOUNDCLOUD", "YOUTUBE_MUSIC"];

interface CachedAudio {
  buffer: Buffer;
  contentType: string;
  cachedAt: number;
}

const audioCache = new Map<string, CachedAudio>();
const inflightFetches = new Map<string, Promise<CachedAudio>>();
const CACHE_TTL = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 15;

function evictStale() {
  const now = Date.now();
  for (const [key, entry] of audioCache) {
    if (now - entry.cachedAt > CACHE_TTL) audioCache.delete(key);
  }
  if (audioCache.size > MAX_CACHE_ENTRIES) {
    const oldest = [...audioCache.entries()].sort((a, b) => a[1].cachedAt - b[1].cachedAt);
    for (let i = 0; i < oldest.length - MAX_CACHE_ENTRIES; i++) {
      audioCache.delete(oldest[i][0]);
    }
  }
}

async function fetchAndCache(cacheKey: string, streamUrl: string): Promise<CachedAudio> {
  const audioRes = await fetch(streamUrl, {
    headers: { Range: "bytes=0-" },
  });
  if (!audioRes.ok && audioRes.status !== 206) throw new Error("Stream fetch failed");

  const arrayBuffer = await audioRes.arrayBuffer();
  const entry: CachedAudio = {
    buffer: Buffer.from(arrayBuffer),
    contentType: audioRes.headers.get("Content-Type") || "audio/mp4",
    cachedAt: Date.now(),
  };

  evictStale();
  audioCache.set(cacheKey, entry);
  inflightFetches.delete(cacheKey);
  return entry;
}

async function fetchHlsAndCache(cacheKey: string, m3u8Url: string): Promise<CachedAudio> {
  const playlistRes = await fetch(m3u8Url);
  if (!playlistRes.ok) throw new Error("HLS playlist fetch failed");

  const playlist = await playlistRes.text();
  const segmentUrls = playlist
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => line.trim());

  if (segmentUrls.length === 0) throw new Error("No segments in HLS playlist");

  const segments = await Promise.all(
    segmentUrls.map(async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Segment fetch failed: ${res.status}`);
      return res.arrayBuffer();
    })
  );

  const totalLength = segments.reduce((sum, seg) => sum + seg.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const seg of segments) {
    combined.set(new Uint8Array(seg), offset);
    offset += seg.byteLength;
  }

  const entry: CachedAudio = {
    buffer: Buffer.from(combined),
    contentType: "audio/mpeg",
    cachedAt: Date.now(),
  };

  evictStale();
  audioCache.set(cacheKey, entry);
  inflightFetches.delete(cacheKey);
  return entry;
}

function serveFromBuffer(cached: CachedAudio, rangeHeader: string | null): NextResponse {
  const total = cached.buffer.length;
  const headers = new Headers();
  headers.set("Content-Type", cached.contentType);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=600");

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : total - 1;
      const chunk = cached.buffer.subarray(start, end + 1);

      headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
      headers.set("Content-Length", String(chunk.length));
      return new NextResponse(new Uint8Array(chunk), { status: 206, headers });
    }
  }

  headers.set("Content-Length", String(total));
  return new NextResponse(new Uint8Array(cached.buffer), { status: 200, headers });
}

function proxyAudio(
  cacheKey: string,
  stream: StreamInfo,
  rangeHeader: string | null
): Promise<NextResponse> {
  const cached = audioCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL) {
    return Promise.resolve(serveFromBuffer(cached, rangeHeader));
  }

  let fetchPromise = inflightFetches.get(cacheKey);
  if (!fetchPromise) {
    fetchPromise = stream.isHls
      ? fetchHlsAndCache(cacheKey, stream.url)
      : fetchAndCache(cacheKey, stream.url);
    inflightFetches.set(cacheKey, fetchPromise);
  }

  return fetchPromise.then((entry) => serveFromBuffer(entry, rangeHeader));
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const platform = req.nextUrl.searchParams.get("platform") as PlatformName;
  const id = req.nextUrl.searchParams.get("id");
  const proxy = req.nextUrl.searchParams.get("proxy") === "1";

  if (!platform || !VALID_PLATFORMS.includes(platform) || !id) {
    return NextResponse.json({ error: "Missing platform or id" }, { status: 400 });
  }

  // YouTube Music streams are served directly by the Railway proxy service —
  // skip Redis cache (URL is deterministic) and skip Vercel-side audio proxying.
  if (platform === "YOUTUBE_MUSIC") {
    const stream = await getStreamUrl(platform, id);
    if (!stream) {
      return NextResponse.json({ error: "No stream available" }, { status: 404 });
    }
    return NextResponse.json(stream);
  }

  // SoundCloud: cache the resolved stream URL in Redis
  const streamCacheKey = `stream:${platform}:${id}`;
  let stream: StreamInfo | null;
  try {
    stream = await cacheGet<StreamInfo | null>(
      streamCacheKey,
      TTL.STREAM_URL,
      () => getStreamUrl(platform, id)
    );
  } catch (err) {
    console.error(`[stream-url] getStreamUrl threw for ${platform}:${id}:`, (err as Error).message);
    return NextResponse.json({ error: "Stream resolution failed" }, { status: 502 });
  }
  if (!stream) {
    console.error(`[stream-url] no stream for ${platform}:${id}`);
    return NextResponse.json({ error: "No stream available" }, { status: 404 });
  }

  // HLS streams can't be played by the browser's Audio element directly.
  // When the client asks for a URL (non-proxy), point it at the proxy endpoint
  // so the server concatenates HLS segments into a single playable file.
  if (!proxy && stream.isHls) {
    const proxyUrl = `/api/music/stream-url?platform=${platform}&id=${id}&proxy=1`;
    return NextResponse.json({ url: proxyUrl });
  }

  if (proxy) {
    const cacheKey = `${platform}:${id}`;
    const rangeHeader = req.headers.get("range");

    try {
      return await proxyAudio(cacheKey, stream, rangeHeader);
    } catch {
      inflightFetches.delete(cacheKey);
      return NextResponse.json({ error: "Stream fetch failed" }, { status: 502 });
    }
  }

  return NextResponse.json(stream);
}
