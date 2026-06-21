declare module "ytmusic-api" {
  interface Thumbnail {
    url: string;
    width: number;
    height: number;
  }

  interface SongResult {
    videoId: string;
    name: string;
    artist?: { name: string; artistId?: string };
    album?: { name: string; albumId?: string };
    thumbnails: Thumbnail[];
    duration: number;
  }

  class YTMusic {
    initialize(): Promise<void>;
    searchSongs(query: string): Promise<SongResult[]>;
    searchAlbums(query: string): Promise<unknown[]>;
    searchArtists(query: string): Promise<unknown[]>;
  }

  export default YTMusic;
}
