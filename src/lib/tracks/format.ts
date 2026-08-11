import type { TrackCandidate } from "@/lib/gateway/types";

/** `251` → `4:11`. Faixa do Soulseek às vezes vem sem duração. */
export function duracao(segundos: number | null): string {
  if (!segundos || segundos < 0) return "";
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

/**
 * `MP3 320` / `FLAC`.
 *
 * FLAC não reporta bitrate — mostrar "FLAC null" seria pior que mostrar só o
 * formato, que já diz tudo que importa sobre a qualidade dele.
 */
export function qualidade(track: Pick<TrackCandidate, "format" | "bitrate">): string {
  const formato = track.format.replace(".", "").toUpperCase();
  return track.bitrate ? `${formato} ${track.bitrate}` : formato;
}
