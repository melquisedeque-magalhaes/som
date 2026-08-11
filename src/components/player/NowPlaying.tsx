"use client";

import { useState } from "react";
import {
  AudioLines,
  ChevronDown,
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { usePlayer } from "./PlayerProvider";
import { useFavorites } from "@/components/useFavorites";

function mmss(total: number): string {
  const seguro = Number.isFinite(total) && total > 0 ? total : 0;
  return `${Math.floor(seguro / 60)}:${String(Math.floor(seguro % 60)).padStart(2, "0")}`;
}

/** Cor de fundo estável por álbum, como nas outras telas. */
function corDoAlbum(id: string): string {
  const soma = [...id].reduce((total, letra) => total + letra.charCodeAt(0), 0);
  return `hsl(${soma % 360} 32% 22%)`;
}

/**
 * Tela cheia do que está tocando — o desenho do Pencil.
 *
 * No celular cobre a tela; no desktop é um painel à direita, para a navegação
 * continuar visível. É a mesma fila do mini player: aqui só mostra maior e dá
 * acesso a barra de progresso, aleatório, repetição e à fila.
 */
export function NowPlaying({ onClose }: { onClose: () => void }) {
  const { current, playing, progressSec, state, toggle, next, prev, seek, setShuffle, cycleRepeat, play } =
    usePlayer();
  const { ehFavorito, alternar } = useFavorites();
  const [vendoFila, setVendoFila] = useState(false);

  if (!current) return null;

  const duracao = current.durationSec || 0;
  const pct = duracao > 0 ? Math.min(100, (progressSec / duracao) * 100) : 0;
  const favorita = ehFavorito("track", current.id);
  const restante = Math.max(0, duracao - progressSec);

  return (
    <section
      className="bg-bg fixed inset-0 z-50 flex flex-col md:inset-y-0 md:right-0 md:left-auto md:w-[26rem] md:border-l md:border-line"
      style={{ background: `linear-gradient(${corDoAlbum(current.albumId ?? current.id)}, #0A0A0B 55%)` }}
    >
      <header className="flex items-center gap-3 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onClose} aria-label="Fechar" className="p-1">
          <ChevronDown className="size-6" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-muted text-[10.5px] font-bold tracking-widest">TOCANDO DE</p>
          <p className="truncate text-[13px] font-semibold">{state.origin ?? "sua biblioteca"}</p>
        </div>
        <button
          type="button"
          onClick={() => setVendoFila((atual) => !atual)}
          aria-label="Fila"
          className="p-1"
        >
          <ListMusic className={vendoFila ? "text-accent size-5" : "text-muted size-5"} />
        </button>
      </header>

      {vendoFila ? (
        <div className="flex-1 overflow-y-auto px-5 pb-8">
          <h2 className="text-muted mt-2 text-[11px] font-bold tracking-widest">A SEGUIR</h2>
          <div className="mt-2 flex flex-col">
            {state.tracks.map((faixa, posicao) => (
              <button
                key={`${faixa.id}-${posicao}`}
                type="button"
                onClick={() => play(state.tracks, posicao, state.origin)}
                className={`flex items-center gap-3 rounded-md px-2 py-2.5 text-left ${
                  posicao === state.index ? "bg-elevated" : ""
                }`}
              >
                <span className="w-5 shrink-0 text-center">
                  {posicao === state.index ? (
                    <AudioLines className="text-accent size-4" />
                  ) : (
                    <span className="text-muted text-xs">{posicao + 1}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{faixa.title}</span>
                  <span className="text-muted block truncate text-[11px]">{faixa.artist}</span>
                </span>
                <span className="text-muted text-[11px]">{mmss(faixa.durationSec)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center px-7">
          {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada por render */}
          <img
            src={current.coverUrl}
            alt={current.title}
            className="bg-elevated mx-auto aspect-square w-full max-w-sm rounded-xl object-cover shadow-2xl"
          />

          <div className="mt-7 flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[22px] leading-tight font-bold tracking-tight">{current.title}</h1>
              <p className="text-muted mt-1 truncate text-sm">{current.artist}</p>
            </div>
            <button
              type="button"
              onClick={() => alternar("track", current.id)}
              aria-label={favorita ? "Desfavoritar" : "Favoritar"}
              className="mt-1 shrink-0"
            >
              <Heart className={favorita ? "text-accent size-6 fill-current" : "text-muted size-6"} />
            </button>
          </div>

          {/* A barra é um range de verdade: arrastar tem de mudar o tempo, não só
              mostrar. Um progresso que não busca é decoração. */}
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(duracao))}
            value={Math.floor(progressSec)}
            onChange={(evento) => seek(Number(evento.target.value))}
            aria-label="Posição da faixa"
            className="accent-accent mt-6 h-1 w-full appearance-none rounded-full"
            style={{
              background: `linear-gradient(to right, var(--color-accent) ${pct}%, var(--color-line) ${pct}%)`,
            }}
          />
          <div className="text-muted mt-2 flex justify-between text-[11px]">
            <span>{mmss(progressSec)}</span>
            <span>-{mmss(restante)}</span>
          </div>

          <div className="mt-5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShuffle(!state.shuffle)}
              aria-label="Aleatório"
              aria-pressed={state.shuffle}
            >
              <Shuffle className={state.shuffle ? "text-accent size-5" : "text-muted size-5"} />
            </button>
            <button type="button" onClick={prev} aria-label="Anterior">
              <SkipBack className="size-7" />
            </button>
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pausar" : "Tocar"}
              className="bg-fg text-bg grid size-16 place-items-center rounded-full"
            >
              {playing ? <Pause className="size-7" /> : <Play className="size-7" />}
            </button>
            <button type="button" onClick={next} aria-label="Próxima">
              <SkipForward className="size-7" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repetir: ${state.repeat}`}
              aria-pressed={state.repeat !== "off"}
            >
              {state.repeat === "one" ? (
                <Repeat1 className="text-accent size-5" />
              ) : (
                <Repeat className={state.repeat === "all" ? "text-accent size-5" : "text-muted size-5"} />
              )}
            </button>
          </div>

          <p className="text-muted mt-7 mb-8 text-center text-[11px]">
            {state.index + 1} de {state.tracks.length} na fila
          </p>
        </div>
      )}
    </section>
  );
}
