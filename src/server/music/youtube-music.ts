import YTMusic from "ytmusic-api";
import { MusicProvider } from "./provider";
import { UnifiedSearchResult, StreamInfo } from "./types";

const YT_STREAM_URL = process.env.YT_STREAM_URL;
const YT_STREAM_SECRET = process.env.YT_STREAM_SECRET;

let api: YTMusic | null = null;
let initialized = false;

// Cache extracted stream URLs to avoid calling the extraction service repeatedly
const streamCache = new Map<string, { url: string; expiresAt: number }>();

// Cache search results so offset-based pagination works without re-fetching
const searchCache = new Map<string, { results: UnifiedSearchResult[]; expiresAt: number }>();

async function getApi(): Promise<YTMusic> {
  if (!api) {
    api = new YTMusic();
  }
  if (!initialized) {
    await api.initialize();
    initialized = true;
  }
  return api;
}

export const youtubeMusicProvider: MusicProvider = {
  platform: "YOUTUBE_MUSIC",

  async search(query, limit = 10, offset = 0): Promise<UnifiedSearchResult[]> {
    const cacheKey = query.toLowerCase().trim();
    const cached = searchCache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.results.slice(offset, offset + limit);
    }

    const ytm = await getApi();
    const results = await ytm.searchSongs(query);

    const mapped = results.map((track) => ({
      platform: "YOUTUBE_MUSIC" as const,
      externalId: track.videoId,
      title: track.name,
      artist: track.artist?.name || "Unknown",
      albumName: track.album?.name,
      albumArtUrl: track.thumbnails?.sort((a, b) => b.width - a.width)[0]?.url,
      sourceUrl: `https://music.youtube.com/watch?v=${track.videoId}`,
      durationMs: (track.duration || 0) * 1000,
    }));

    searchCache.set(cacheKey, { results: mapped, expiresAt: Date.now() + 5 * 60 * 1000 });

    return mapped.slice(offset, offset + limit);
  },

  async getStreamUrl(externalId): Promise<StreamInfo | null> {
    const cached = streamCache.get(externalId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    if (!YT_STREAM_URL) {
      console.warn("YT_STREAM_URL not configured");
      return null;
    }

    try {
      const headers: Record<string, string> = {};
      if (YT_STREAM_SECRET) {
        headers["Authorization"] = `Bearer ${YT_STREAM_SECRET}`;
      }

      const res = await fetch(
        `${YT_STREAM_URL}/extract?id=${encodeURIComponent(externalId)}`,
        { headers, signal: AbortSignal.timeout(20000) }
      );

      if (!res.ok) return null;

      const data = await res.json() as { url: string; expiresAt: number };
      if (!data.url) return null;

      streamCache.set(externalId, data);
      return data;
    } catch (e) {
      console.warn("yt-stream extraction failed:", (e as Error).message?.slice(0, 100));
      return null;
    }
  },
};
