export type Album = {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  year: number | null;
  trackCount: number;
  coverUrl: string;
  durationSec: number;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  albumId: string;
  coverUrl: string;
  trackNo: number;
  durationSec: number;
  streamUrl: string;
  /** Caminho relativo à raiz da biblioteca; é o que o gateway apaga. */
  path: string | null;
};

export type Artist = {
  id: string;
  name: string;
  albumCount: number;
  imageUrl: string | null;
};

export type SubsonicAlbum = {
  id: string;
  name: string;
  artist?: string;
  artistId?: string;
  year?: number;
  songCount?: number;
  duration?: number;
  coverArt?: string;
};

export type SubsonicSong = {
  id: string;
  title: string;
  artist?: string;
  albumId?: string;
  track?: number;
  duration?: number;
  path?: string;
};

export type Playlist = {
  id: string;
  name: string;
  trackCount: number;
  durationSec: number;
  coverUrls: string[];
};

export type SubsonicPlaylist = {
  id: string;
  name: string;
  songCount?: number;
  duration?: number;
  entry?: SubsonicSong[];
  coverArt?: string;
};
