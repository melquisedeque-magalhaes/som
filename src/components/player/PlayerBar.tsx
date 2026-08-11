"use client";

import {
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react";
import { useState } from "react";
import { usePlayer } from "./PlayerProvider";
import { NowPlaying } from "./NowPlaying";
import { useFavorites } from "@/components/useFavorites";

function mmss(total: number): string {
  const safe = Number.isFinite(total) ? Math.max(0, total) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Barra completa no desktop; no celular vira o mini player do desenho —
 * capa, título e dois controles, com a trilha fina no topo.
 */
export function PlayerBar() {
  const { current, playing, progressSec, state, toggle, next, prev, seek, setShuffle, cycleRepeat } = usePlayer();
  const { ehFavorito, alternar } = useFavorites();
  const [expandido, setExpandido] = useState(false);
  if (!current) return null;

  const favorita = ehFavorito("track", current.id);

  const total = current.durationSec || 1;
  const RepeatIcon = state.repeat === "one" ? Repeat1 : Repeat;
  const pct = Math.min(100, Math.round((progressSec / total) * 100));

  return (
    <>
      {/* celular */}
      <footer className="bg-elevated border-line fixed inset-x-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-xl border md:hidden">
        <div className="bg-line h-0.5 w-full">
          <div className="bg-accent h-0.5" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex items-center gap-3 p-2.5">
          {/* Toque no que está tocando abre a tela cheia — é o gesto que todo
              player tem, e sem ele a tela não teria como ser alcançada. */}
          <button
            type="button"
            onClick={() => setExpandido(true)}
            aria-label="Abrir o que está tocando"
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada por render */}
            <img
              src={current.coverUrl}
              alt=""
              className="bg-surface size-10.5 shrink-0 rounded-md object-cover"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold">{current.title}</span>
              <span className="text-muted block truncate text-[11px]">{current.artist}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => alternar("track", current.id)}
            aria-label={favorita ? "Desfavoritar" : "Favoritar"}
          >
            <Heart className={favorita ? "text-accent size-5 fill-current" : "text-muted size-5"} />
          </button>
          <button type="button" onClick={toggle} aria-label={playing ? "Pausar" : "Tocar"}>
            {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
          </button>
          <button type="button" onClick={next} aria-label="Próxima">
            <SkipForward className="text-muted size-5" />
          </button>
        </div>
      </footer>

      {/* desktop */}
      <footer className="bg-surface hidden h-22 shrink-0 items-center gap-6 px-6 md:flex">
        <div className="flex w-75 items-center gap-3">
          <button
            type="button"
            onClick={() => setExpandido((atual) => !atual)}
            aria-label="Abrir o que está tocando"
            className="flex min-w-0 items-center gap-3 text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada por render */}
            <img
              src={current.coverUrl}
              alt=""
              className="bg-elevated size-13 shrink-0 rounded-md object-cover"
            />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold">{current.title}</span>
              <span className="text-muted block truncate text-xs">{current.artist}</span>
            </span>
          </button>
          <button
          type="button"
          onClick={() => alternar("track", current.id)}
          aria-label={favorita ? "Desfavoritar" : "Favoritar"}
          className="shrink-0"
        >
          <Heart className={favorita ? "text-accent size-4 fill-current" : "text-muted size-4"} />
        </button>
        </div>

        <div className="flex flex-1 flex-col items-center gap-2">
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setShuffle(!state.shuffle)} aria-label="Aleatório">
              <Shuffle className={state.shuffle ? "text-accent size-4" : "text-muted size-4"} />
            </button>
            <button type="button" onClick={prev} aria-label="Anterior">
              <SkipBack className="size-5" />
            </button>
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pausar" : "Tocar"}
              className="bg-fg grid size-9.5 place-items-center rounded-full"
            >
              {playing ? <Pause className="text-bg size-4" /> : <Play className="text-bg size-4" />}
            </button>
            <button type="button" onClick={next} aria-label="Próxima">
              <SkipForward className="size-5" />
            </button>
            <button type="button" onClick={cycleRepeat} aria-label="Repetir">
              <RepeatIcon className={state.repeat === "off" ? "text-muted size-4" : "text-accent size-4"} />
            </button>
          </div>

          <div className="flex w-full items-center gap-2.5">
            <span className="text-muted w-9 text-right text-[11px]">{mmss(progressSec)}</span>
            <input
              type="range"
              min={0}
              max={total}
              step={1}
              value={Math.min(progressSec, total)}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="Progresso"
              className="accent-accent h-1 flex-1"
            />
            <span className="text-muted w-9 text-[11px]">{mmss(total)}</span>
          </div>
        </div>

        <div className="flex w-75 items-center justify-end gap-4">
          <ListMusic className="text-muted size-4" />
          <Volume2 className="text-muted size-4" />
        </div>
      </footer>

      {expandido && <NowPlaying onClose={() => setExpandido(false)} />}
    </>
  );
}
