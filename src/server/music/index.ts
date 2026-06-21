import { MusicProvider } from "./provider";
import { UnifiedSearchResult, PlatformName } from "./types";
import { soundcloudProvider } from "./soundcloud";
import { youtubeMusicProvider } from "./youtube-music";

export type { UnifiedSearchResult, PlatformName, StreamInfo } from "./types";

const providers: MusicProvider[] = [
  soundcloudProvider,
  youtubeMusicProvider,
];

function scoreResult(
  result: UnifiedSearchResult,
  query: string,
  rankIndex: number
): number {
  const q = query.toLowerCase();
  const title = result.title.toLowerCase();
  const artist = result.artist.toLowerCase();

  // Platform's own ranking: first result = 100, decays by 5 per position
  let score = Math.max(0, 100 - rankIndex * 5);

  // Exact title match
  if (title === q) {
    score += 50;
  } else if (title.startsWith(q + " ")) {
    score += 35;
  } else if (title.includes(q)) {
    score += 20;
  }

  // Word-level matching in title
  const qWords = q.split(/\s+/).filter(Boolean);
  const tWords = title.split(/[\s\-–—()[\],./]+/).filter(Boolean);
  const titleHits = qWords.filter((w) =>
    tWords.some((tw) => tw === w || tw.startsWith(w))
  );
  score += (titleHits.length / qWords.length) * 15;

  // Artist match
  const artistHits = qWords.filter((w) => artist.includes(w));
  score += (artistHits.length / qWords.length) * 10;

  return score;
}

export async function searchAllPlatforms(
  query: string,
  limit = 10,
  offset = 0
): Promise<UnifiedSearchResult[]> {
  const results = await Promise.allSettled(
    providers.map((p) => p.search(query, limit, offset))
  );

  const scored: { track: UnifiedSearchResult; score: number }[] = [];

  results.forEach((result, i) => {
    if (result.status === "fulfilled") {
      result.value.forEach((track, rankIdx) => {
        scored.push({ track, score: scoreResult(track, query, rankIdx) });
      });
    } else {
      console.warn(`${providers[i].platform} search failed:`, result.reason);
    }
  });

  scored.sort((a, b) => b.score - a.score);

  return scored.map((s) => s.track);
}

export async function getStreamUrl(platform: PlatformName, externalId: string) {
  const provider = providers.find((p) => p.platform === platform);
  if (!provider) return null;
  return provider.getStreamUrl(externalId);
}
