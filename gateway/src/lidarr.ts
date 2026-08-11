/**
 * Cliente HTTP do Lidarr. Só este arquivo conhece a API key, e ele nunca sai
 * do CT105 — é essa fronteira que permite o app rodar na Vercel.
 */

export type LidarrClient = {
  search(term: string): Promise<unknown[]>;
  albums(): Promise<any[]>;
  album(id: number): Promise<any>;
  queue(): Promise<{ records: any[] }>;
  releases(albumId: number): Promise<any[]>;
  addAlbum(payload: unknown): Promise<{ id: number }>;
  monitor(albumIds: number[]): Promise<unknown>;
  artist(id: number): Promise<any>;
  monitorArtist(id: number): Promise<unknown>;
  grabRelease(release: unknown): Promise<unknown>;
  removeFromQueue(id: number): Promise<unknown>;
  unmonitor(albumIds: number[]): Promise<unknown>;
  command(name: string, body?: Record<string, unknown>): Promise<unknown>;
};

const QUALITY_PROFILE_MP3_320 = 4;
const METADATA_PROFILE_STANDARD = 1;
const ROOT_FOLDER = "/data/musicas";

function config(): { base: string; key: string } {
  const base = process.env.LIDARR_URL ?? "http://lidarr:8686";
  const key = process.env.LIDARR_API_KEY;
  if (!key) throw new Error("LIDARR_API_KEY obrigatorio");
  return { base: base.replace(/\/$/, ""), key };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const { base, key } = config();
  const res = await fetch(`${base}/api/v1${path}`, {
    ...init,
    headers: { "X-Api-Key": key, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`lidarr ${path} respondeu ${res.status}`);
  return (await res.json()) as T;
}

export const lidarr: LidarrClient = {
  search: (term) => call<unknown[]>(`/search?term=${encodeURIComponent(term)}`),
  albums: () => call<any[]>("/album"),
  album: (id) => call<any>(`/album/${id}`),
  queue: () => call<{ records: any[] }>("/queue?pageSize=200"),
  releases: (albumId) => call<any[]>(`/release?albumId=${albumId}`),
  addAlbum: (payload) => call<{ id: number }>("/album", { method: "POST", body: JSON.stringify(payload) }),
  monitor: (albumIds) =>
    call<unknown>("/album/monitor", { method: "PUT", body: JSON.stringify({ albumIds, monitored: true }) }),
  artist: (id) => call<any>(`/artist/${id}`),
  // Artista desmonitorado faz o refresh desmonitorar os álbuns de volta, então
  // o PUT devolve o objeto inteiro com monitored: true.
  monitorArtist: async (id) => {
    const artist = await call<any>(`/artist/${id}`);
    return call<unknown>(`/artist/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...artist, monitored: true }),
    });
  },
  grabRelease: (release) => call<unknown>("/release", { method: "POST", body: JSON.stringify(release) }),
  // removeFromClient=false: o arquivo já foi movido para a biblioteca pelo
  // rescue, então não há o que apagar no slskd.
  removeFromQueue: (id) =>
    call<unknown>(`/queue/${id}?removeFromClient=false&blocklist=false`, { method: "DELETE" }),
  unmonitor: (albumIds) =>
    call<unknown>("/album/monitor", { method: "PUT", body: JSON.stringify({ albumIds, monitored: false }) }),
  command: (name, body = {}) =>
    call<unknown>("/command", { method: "POST", body: JSON.stringify({ name, ...body }) }),
};

/**
 * Monta o payload de criação de álbum.
 *
 * `monitor: "none"` no artista é deliberado: sem isso o Lidarr baixa a
 * discografia inteira. O efeito colateral — descobrir em 10/08/2026 — é que o
 * álbum pedido também nasce desmonitorado, então quem chama precisa invocar
 * `monitor([id])` em seguida, sempre.
 */
export function buildAddAlbumPayload(input: { albumMbid: string; artistMbid: string | null; title: string }) {
  return {
    foreignAlbumId: input.albumMbid,
    title: input.title,
    monitored: true,
    anyReleaseOk: true,
    addOptions: { searchForNewAlbum: false },
    artist: {
      foreignArtistId: input.artistMbid,
      qualityProfileId: QUALITY_PROFILE_MP3_320,
      metadataProfileId: METADATA_PROFILE_STANDARD,
      rootFolderPath: ROOT_FOLDER,
      monitored: true,
      monitorNewItems: "none",
      addOptions: { monitor: "none", searchForMissingAlbums: false },
    },
  };
}
