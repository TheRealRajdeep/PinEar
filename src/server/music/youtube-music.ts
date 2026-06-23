import YTMusic from "ytmusic-api";
import { execFile } from "child_process";
import { promisify } from "util";
import { MusicProvider } from "./provider";
import { UnifiedSearchResult, StreamInfo } from "./types";

const execFileAsync = promisify(execFile);

let api: YTMusic | null = null;
let initialized = false;

// Cache extracted stream URLs to avoid calling yt-dlp repeatedly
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

    try {
      const { stdout } = await execFileAsync("yt-dlp", [
        "-f", "bestaudio[ext=m4a]/bestaudio",
        "-g",
        "--no-warnings",
        `https://music.youtube.com/watch?v=${externalId}`,
      ], { timeout: 15000 });

      const url = stdout.trim();
      if (!url) return null;

      const result = {
        url,
        expiresAt: Date.now() + 4 * 60 * 60 * 1000,
      };
      streamCache.set(externalId, result);
      return result;
    } catch (e) {
      console.warn("yt-dlp extraction failed:", (e as Error).message?.slice(0, 100));
      return null;
    }
  },
};
