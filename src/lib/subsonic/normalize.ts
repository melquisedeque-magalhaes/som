import { createHash, randomBytes } from "node:crypto";
import type { Album, Artist, Playlist, SubsonicAlbum, SubsonicPlaylist, SubsonicSong, Track } from "./types";

const CLIENT = "som";
const API_VERSION = "1.16.1";

function baseUrl(): string {
  const url = process.env.NAVIDROME_URL;
  if (!url) throw new Error("NAVIDROME_URL obrigatorio");
  return url.replace(/\/$/, "");
}

/**
 * Autenticação do Subsonic por token: `t = md5(senha + salt)`, com salt novo a
 * cada chamada. A senha nunca vai na query — nem a de serviço.
 */
export function subsonicAuth(
  user: string,
  password: string,
  salt: string = randomBytes(6).toString("hex")
): { u: string; t: string; s: string } {
  const t = createHash("md5").update(password + salt).digest("hex");
  return { u: user, t, s: salt };
}

function serviceCredentials(): { user: string; password: string } {
  const user = process.env.NAVIDROME_SERVICE_USER;
  const password = process.env.NAVIDROME_SERVICE_PASSWORD;
  if (!user || !password) throw new Error("credenciais de servico do Navidrome obrigatorias");
  return { user, password };
}

/**
 * URL assinada com o usuário de serviço. É isso que permite o browser puxar
 * áudio e capa direto do Navidrome, sem passar pela Vercel e sem que a senha
 * do usuário logado precise existir na sessão.
 */
function signedUrl(endpoint: string, params: Record<string, string>): string {
  const url = baseUrl();
  const { user, password } = serviceCredentials();
  const query = new URLSearchParams({
    ...params,
    ...subsonicAuth(user, password),
    v: API_VERSION,
    c: CLIENT,
    f: "json",
  });
  return `${url}/rest/${endpoint}?${query.toString()}`;
}

export function streamUrl(trackId: string): string {
  return signedUrl("stream.view", { id: trackId });
}

export function coverUrl(coverArtId: string): string {
  return signedUrl("getCoverArt.view", { id: coverArtId, size: "512" });
}

export function normalizeAlbum(raw: SubsonicAlbum): Album {
  return {
    id: raw.id,
    title: raw.name,
    artist: raw.artist ?? "",
    artistId: raw.artistId ?? "",
    year: raw.year ?? null,
    trackCount: raw.songCount ?? 0,
    durationSec: raw.duration ?? 0,
    coverUrl: coverUrl(raw.coverArt ?? raw.id),
  };
}

export function normalizeTrack(raw: SubsonicSong): Track {
  return {
    id: raw.id,
    title: raw.title,
    artist: raw.artist ?? "",
    albumId: raw.albumId ?? "",
    trackNo: raw.track ?? 0,
    durationSec: raw.duration ?? 0,
    streamUrl: streamUrl(raw.id),
    // A capa da FAIXA vem do `coverArt` dela e cai para o álbum: sem isto o
    // player não tinha imagem nenhuma para mostrar.
    coverUrl: coverUrl((raw as { coverArt?: string }).coverArt ?? raw.albumId ?? raw.id),
    path: raw.path ?? null,
  };
}

export function normalizeArtist(raw: {
  id: string;
  name: string;
  albumCount?: number;
  artistImageUrl?: string;
}): Artist {
  return {
    id: raw.id,
    name: raw.name,
    albumCount: raw.albumCount ?? 0,
    imageUrl: raw.artistImageUrl ?? null,
  };
}

/**
 * A playlist mostra um mosaico com as capas das primeiras faixas, como no
 * desenho. O Subsonic não devolve capa de playlist de forma confiável, então
 * as capas vêm das próprias músicas.
 */
export function normalizePlaylist(raw: SubsonicPlaylist): Playlist {
  const entries = raw.entry ?? [];
  const coverIds: string[] = [];
  for (const song of entries) {
    const id = (song as { coverArt?: string }).coverArt ?? song.albumId;
    if (id && !coverIds.includes(id)) coverIds.push(id);
    if (coverIds.length === 4) break;
  }
  // `getPlaylists` não devolve as faixas, só `getPlaylist` devolve. Sem cair
  // para o coverArt da própria playlist, a listagem ficaria sem capa nenhuma.
  const ids = coverIds.length > 0 ? coverIds : raw.coverArt ? [raw.coverArt] : [];

  return {
    id: raw.id,
    name: raw.name,
    trackCount: raw.songCount ?? entries.length,
    durationSec: raw.duration ?? 0,
    coverUrls: ids.map((id) => coverUrl(id)),
  };
}
