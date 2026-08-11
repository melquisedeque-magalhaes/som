export type LidarrAlbum = {
  id: number;
  foreignAlbumId: string;
  title: string;
  monitored: boolean;
  artist: { artistName: string };
  statistics?: { trackFileCount: number; totalTrackCount: number };
};

export type LidarrQueueItem = {
  albumId: number;
  size: number;
  sizeleft: number;
  status: string;
  trackedDownloadState: string;
};

export type RequestStatus = "searching" | "downloading" | "importing" | "done" | "failed";

export type MusicRequest = {
  id: string;
  albumMbid: string;
  title: string;
  artist: string;
  status: RequestStatus;
  progress: number;
  detail: string;
  failureReason: string | null;
};

/**
 * Traduz o estado espalhado do Lidarr (álbum + fila + rejeições) numa palavra
 * só, mais o motivo quando falha.
 *
 * `failed` carrega o texto da rejeição de propósito: em 10/08/2026 o Lidarr
 * rejeitou 25 releases em silêncio porque o protocolo do plugin estava
 * desabilitado no Delay Profile, e a fila vazia era indistinguível de
 * "não encontrei nada".
 */
export function mapRequestStatus(input: {
  album: LidarrAlbum;
  queue: LidarrQueueItem[];
  rejections: string[];
}): MusicRequest {
  const { album, queue, rejections } = input;
  const have = album.statistics?.trackFileCount ?? 0;
  const total = album.statistics?.totalTrackCount ?? 0;
  const item = queue.find((entry) => entry.albumId === album.id);

  const base = {
    id: String(album.id),
    albumMbid: album.foreignAlbumId,
    title: album.title,
    artist: album.artist.artistName,
    failureReason: null as string | null,
  };

  if (total > 0 && have >= total) {
    return { ...base, status: "done", progress: 1, detail: "Na biblioteca" };
  }

  if (item) {
    if (item.sizeleft === 0) {
      return { ...base, status: "importing", progress: 1, detail: "Importando para a biblioteca" };
    }
    const downloaded = item.size > 0 ? (item.size - item.sizeleft) / item.size : 0;
    return {
      ...base,
      status: "downloading",
      progress: downloaded,
      detail: `Baixando · ${have} de ${total} faixas`,
    };
  }

  if (have > 0) {
    return { ...base, status: "importing", progress: have / total, detail: "Importando para a biblioteca" };
  }

  if (rejections.length > 0) {
    return {
      ...base,
      status: "failed",
      progress: 0,
      detail: "Nenhuma fonte aprovada",
      failureReason: rejections[0],
    };
  }

  return { ...base, status: "searching", progress: 0, detail: "Procurando fonte no Soulseek" };
}
