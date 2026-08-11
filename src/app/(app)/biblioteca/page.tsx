"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Heart, Loader2, Play } from "lucide-react";
import { api } from "@/lib/api";
import { AlbumCard } from "@/components/AlbumCard";
import { useFavorites } from "@/components/useFavorites";
import { usePlayer } from "@/components/player/PlayerProvider";
import type { Album, Artist } from "@/lib/subsonic/types";

type Aba = "albuns" | "artistas" | "favoritos";

const ORDENS = [
  { valor: "newest", rotulo: "Adicionados recentemente" },
  { valor: "alphabeticalByName", rotulo: "Ordem alfabética" },
  { valor: "byYear", rotulo: "Por ano" },
  { valor: "frequent", rotulo: "Mais tocados" },
] as const;

function totalDuracao(albuns: Album[]): string {
  const segundos = albuns.reduce((soma, album) => soma + album.durationSec, 0);
  const horas = Math.floor(segundos / 3600);
  const minutos = Math.round((segundos % 3600) / 60);
  return horas > 0 ? `${horas}h${String(minutos).padStart(2, "0")}` : `${minutos} min`;
}

export default function BibliotecaPage() {
  const [aba, setAba] = useState<Aba>("albuns");
  const [ordem, setOrdem] = useState<string>("newest");
  const { favoritos, carregando: carregandoFavoritos, ehFavorito, alternar } = useFavorites();
  const { play } = usePlayer();

  const albuns = useQuery({
    queryKey: ["albums", ordem],
    queryFn: () => api<{ items: Album[] }>(`/api/library/albums?sort=${ordem}`),
    enabled: aba === "albuns",
  });

  const artistas = useQuery({
    queryKey: ["artists"],
    queryFn: () => api<{ items: Artist[] }>("/api/library/artists"),
    enabled: aba === "artistas",
  });

  const carregando =
    aba === "albuns" ? albuns.isLoading : aba === "artistas" ? artistas.isLoading : carregandoFavoritos;
  const erro = aba === "albuns" ? albuns.error : aba === "artistas" ? artistas.error : null;
  const lista = albuns.data?.items ?? [];

  return (
    <main className="flex-1 overflow-y-auto px-5 pt-5 pb-40 md:px-9 md:py-7 md:pb-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight md:text-[26px]">Sua biblioteca</h1>
          <p className="text-muted mt-1 text-[13px]">
            {lista.length > 0
              ? `${lista.length} álbuns · ${lista.reduce((s, a) => s + a.trackCount, 0)} faixas · ${totalDuracao(lista)}`
              : "o que já chegou no seu servidor"}
          </p>
        </div>

        {aba === "albuns" && (
          <label className="bg-surface border-line flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
            <span className="text-muted">ordenar</span>
            <select
              value={ordem}
              onChange={(event) => setOrdem(event.target.value)}
              aria-label="Ordenar por"
              className="text-fg bg-transparent font-medium outline-none"
            >
              {ORDENS.map((opcao) => (
                <option key={opcao.valor} value={opcao.valor} className="bg-surface">
                  {opcao.rotulo}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="mt-5 flex gap-2">
        {(
          [
            ["albuns", "Álbuns"],
            ["artistas", "Artistas"],
            ["favoritos", "Favoritos"],
          ] as const
        ).map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            onClick={() => setAba(chave)}
            className={`rounded-full px-4 py-2 text-[13px] font-semibold ${
              aba === chave ? "bg-accent text-accent-ink" : "bg-surface border-line text-muted border"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {carregando && (
        <p className="text-muted mt-6 flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> carregando…
        </p>
      )}
      {erro && <p className="text-danger mt-6 text-sm">{(erro as Error).message}</p>}

      {aba === "albuns" && (
        <>
          {!carregando && lista.length === 0 && (
            <p className="text-muted mt-6 text-sm">
              biblioteca vazia — use <span className="text-accent font-semibold">Buscar</span> para pedir seu
              primeiro álbum
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
            {lista.map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
        </>
      )}

      {aba === "favoritos" && (
        <div className="mt-5 flex flex-col gap-8">
          {(favoritos?.albums.length ?? 0) > 0 && (
            <section>
              <h2 className="text-muted text-[11px] font-bold tracking-widest">ÁLBUNS FAVORITOS</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
                {favoritos?.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          {(favoritos?.tracks.length ?? 0) > 0 && (
            <section>
              <h2 className="text-muted text-[11px] font-bold tracking-widest">FAIXAS FAVORITAS</h2>
              <div className="mt-3 flex flex-col">
                {favoritos?.tracks.map((track, index) => (
                  <div key={track.id} className="hover:bg-surface flex items-center gap-3 rounded-md px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => play(favoritos.tracks, index)}
                      aria-label={`Tocar ${track.title}`}
                      className="text-muted hover:text-accent shrink-0"
                    >
                      <Play className="size-4" />
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{track.title}</span>
                      <span className="text-muted block truncate text-xs">{track.artist}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => alternar("track", track.id)}
                      aria-label={`Desfavoritar ${track.title}`}
                      className="shrink-0"
                    >
                      <Heart
                        className={
                          ehFavorito("track", track.id) ? "text-accent size-4 fill-current" : "text-muted size-4"
                        }
                      />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {!carregandoFavoritos &&
            (favoritos?.albums.length ?? 0) === 0 &&
            (favoritos?.tracks.length ?? 0) === 0 && (
              <p className="text-muted text-sm">
                nada favoritado ainda — toque no coração de uma faixa ou álbum
              </p>
            )}
        </div>
      )}

      {aba === "artistas" && (
        <div className="mt-4 flex flex-wrap gap-5">
          {(artistas.data?.items ?? []).map((artist) => (
            <Link
              key={artist.id}
              href={`/biblioteca?artista=${artist.id}`}
              className="flex w-24 flex-col items-center gap-2.5"
            >
              <div
                className="size-20 rounded-full"
                style={{ background: "radial-gradient(circle at 30% 30%, #2C6E63, #123B34)" }}
              />
              <span className="text-muted w-full text-center text-xs leading-tight font-medium">{artist.name}</span>
            </Link>
          ))}
          {!carregando && (artistas.data?.items ?? []).length === 0 && (
            <p className="text-muted text-sm">nenhum artista ainda</p>
          )}
        </div>
      )}
    </main>
  );
}
