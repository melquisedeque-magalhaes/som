import type { Track } from "@/lib/subsonic/types";

export type QueueState = {
  tracks: Track[];
  index: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  /** De onde a fila veio ("Álbum tal", "Playlist tal") — a tela mostra isso. */
  origin?: string;
};

/** Próxima faixa, ou `null` quando a fila acabou de verdade. */
export function nextIndex(state: QueueState): number | null {
  const total = state.tracks.length;
  if (total === 0) return null;
  if (state.repeat === "one") return state.index;

  if (state.shuffle) {
    if (total === 1) return 0;
    let candidate = state.index;
    while (candidate === state.index) candidate = Math.floor(Math.random() * total);
    return candidate;
  }

  if (state.index + 1 < total) return state.index + 1;
  return state.repeat === "all" ? 0 : null;
}

export function prevIndex(state: QueueState): number {
  return state.index > 0 ? state.index - 1 : 0;
}
