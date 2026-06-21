import { UnifiedSearchResult, StreamInfo } from "./types";

export interface MusicProvider {
  platform: UnifiedSearchResult["platform"];
  search(query: string, limit?: number, offset?: number): Promise<UnifiedSearchResult[]>;
  getStreamUrl(externalId: string): Promise<StreamInfo | null>;
}
