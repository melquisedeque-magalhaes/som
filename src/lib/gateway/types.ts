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

/** Uma faixa achada no Soulseek — existe antes de estar na biblioteca. */
export type TrackCandidate = {
  id: string;
  username: string;
  title: string;
  folder: string;
  format: string;
  sizeMb: number;
  bitrate: number | null;
  seconds: number | null;
  freeSlot: boolean;
  queueLength: number;
};

export type TrackSearchView = {
  complete: boolean;
  state: string;
  /** Arquivos já contados; anda antes de existir resultado legível. */
  found: number;
  /** O termo que foi de fato para o Soulseek, já sem ruído. */
  term: string;
  /** Busca mais curta a oferecer quando não achou nada; nulo se não há. */
  suggestion: string | null;
  tracks: TrackCandidate[];
};

/** Título de música conhecido, para o usuário não adivinhar as palavras. */
export type Suggestion = { title: string; artist: string };

export type TrackDownload = {
  title: string;
  state: string;
  percent: number;
  done: boolean;
  failed: boolean;
};

export type ReleaseOption = {
  guid: string;
  title: string;
  sizeMb: number;
  quality: string;
  approved: boolean;
  rejection: string | null;
};
