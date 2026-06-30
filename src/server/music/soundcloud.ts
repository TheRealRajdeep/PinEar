import { MusicProvider } from "./provider";
import { UnifiedSearchResult, StreamInfo } from "./types";

const SC_API = "https://api-v2.soundcloud.com";
const FALLBACK_CLIENT_ID = "89n1uhMENQOJPcBqZii6idmfiCzReibQ";
const YT_STREAM_URL = process.env.YT_STREAM_URL;
const YT_STREAM_SECRET = process.env.YT_STREAM_SECRET;

async function scrapeClientId(): Promise<string> {
  const pageRes = await fetch("https://soundcloud.com/", {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const html = await pageRes.text();

  const scriptUrls = html.match(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^\s"]+\.js/g);
  if (!scriptUrls) throw new Error("SoundCloud: could not find script URLs");

  for (const url of scriptUrls.slice(-5)) {
    const scriptRes = await fetch(url);
    const js = await scriptRes.text();
    const match = js.match(/client_id:"([a-zA-Z0-9]+)"/);
    if (match) return match[1];
  }

  throw new Error("SoundCloud: could not extract client_id");
}

let cachedClientId: string | null = null;
let clientIdExpiresAt = 0;
let inflightRefresh: Promise<string> | null = null;

async function getOrRefreshClientId(): Promise<string> {
  if (cachedClientId && Date.now() < clientIdExpiresAt) {
    return cachedClientId;
  }
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    if (process.env.SOUNDCLOUD_CLIENT_ID) {
      return process.env.SOUNDCLOUD_CLIENT_ID;
    }
    try {
      return await scrapeClientId();
    } catch (err) {
      console.warn("[sc] client_id scrape failed, using fallback:", (err as Error).message);
      return FALLBACK_CLIENT_ID;
    }
  })().then((id) => {
    cachedClientId = id;
    clientIdExpiresAt = Date.now() + 60 * 60 * 1000;
    inflightRefresh = null;
    return id;
  }).catch((e) => {
    inflightRefresh = null;
    throw e;
  });
  return inflightRefresh;
}

interface SCTrack {
  id: number;
  title: string;
  user: { username: string };
  artwork_url: string | null;
  duration: number;
  permalink_url: string;
  media?: {
    transcodings?: Array<{
      url: string;
      format: { protocol: string; mime_type: string };
    }>;
  };
}

export const soundcloudProvider: MusicProvider = {
  platform: "SOUNDCLOUD",

  async search(query, limit = 10, offset = 0): Promise<UnifiedSearchResult[]> {
    const clientId = await getOrRefreshClientId();
    const params = new URLSearchParams({
      q: query,
      client_id: clientId,
      limit: String(limit),
      offset: String(offset),
    });

    const res = await fetch(`${SC_API}/search/tracks?${params}`);
    if (!res.ok) throw new Error(`SoundCloud search failed: ${res.status}`);

    const data = await res.json();
    const tracks: SCTrack[] = data.collection || [];

    return tracks.map((track) => ({
      platform: "SOUNDCLOUD" as const,
      externalId: String(track.id),
      title: track.title,
      artist: track.user.username,
      albumArtUrl: track.artwork_url?.replace("-large", "-t500x500") ?? undefined,
      sourceUrl: track.permalink_url,
      durationMs: track.duration,
    }));
  },

  async getStreamUrl(externalId): Promise<StreamInfo | null> {
    // Route through Railway microservice (same as YouTube) to avoid
    // SoundCloud blocking Vercel datacenter IPs.
    if (YT_STREAM_URL) {
      const secret = YT_STREAM_SECRET ? `&token=${encodeURIComponent(YT_STREAM_SECRET)}` : "";
      return {
        url: `${YT_STREAM_URL}/sc/stream?id=${encodeURIComponent(externalId)}${secret}`,
      };
    }

    // Fallback: direct SC API (local dev without Railway)
    try {
      const clientId = await getOrRefreshClientId();

      const res = await fetch(`${SC_API}/tracks/${externalId}?client_id=${clientId}`);
      if (!res.ok) {
        console.error(`[sc] track fetch failed: ${res.status} for ${externalId}`);
        return null;
      }

      const track: SCTrack = await res.json();
      const transcodings = track.media?.transcodings;
      if (!transcodings?.length) {
        console.error(`[sc] no transcodings for ${externalId}`);
        return null;
      }

      const progressive = transcodings.find(
        (t) => t.format.protocol === "progressive"
      );
      const hls = transcodings.find(
        (t) => t.format.protocol === "hls" && t.format.mime_type.includes("mpeg")
      );
      const transcoding = progressive || hls;
      if (!transcoding) {
        console.error(`[sc] no usable transcoding for ${externalId}:`, transcodings.map(t => t.format.protocol));
        return null;
      }

      const streamRes = await fetch(`${transcoding.url}?client_id=${clientId}`);
      if (!streamRes.ok) {
        console.error(`[sc] stream resolve failed: ${streamRes.status} for ${externalId}`);
        return null;
      }

      const streamData = await streamRes.json();

      return {
        url: streamData.url,
        expiresAt: Date.now() + 4 * 60 * 60 * 1000,
        isHls: !progressive && !!hls,
      };
    } catch (err) {
      console.error(`[sc] getStreamUrl error for ${externalId}:`, (err as Error).message);
      return null;
    }
  },
};
