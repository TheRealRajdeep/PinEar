export type PlatformName = "SOUNDCLOUD" | "YOUTUBE_MUSIC";

export interface UnifiedSearchResult {
  platform: PlatformName;
  externalId: string;
  title: string;
  artist: string;
  albumName?: string;
  albumArtUrl?: string;
  previewUrl?: string;
  sourceUrl?: string;
  durationMs: number;
}

export interface StreamInfo {
  url: string;
  expiresAt?: number;
  isHls?: boolean;
}
