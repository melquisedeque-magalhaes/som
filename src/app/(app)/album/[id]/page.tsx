"use client";

import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines, Heart, ListPlus, Loader2, Play, Plus, Shuffle, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useRouter } from "next/navigation";
import { usePlayer } from "@/components/player/PlayerProvider";
import { AddToPlaylist } from "@/components/AddToPlaylist";
import { useFavorites } from "@/components/useFavorites";
import type { Album, Track } from "@/lib/subsonic/types";

function mmss(total: number): string {
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(Math.floor(total % 60)).padStart(2, "0")}`;
}

export default function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { play, current, state, setShuffle } = usePlayer();
  const [paraPlaylist, setParaPlaylist] = useState<Track[] | null>(null);
  const { ehFavorito, alternar } = useFavorites();
  const queryClient = useQueryClient();
  const router = useRouter();

  const apagar = useMutation({
    // O alvo vem explícito porque apagar o álbum manda o caminho da PASTA, que
    // não casa com o caminho de nenhuma faixa — sem isso o álbum continuaria na
    // estante depois de apagado.
    mutationFn: ({ paths }: { paths: string[]; alvo: "faixa" | "album" }) =>
      api<{ deleted: number }>("/api/library/delete", { method: "POST", body: JSON.stringify({ paths }) }),
    // A faixa sai da tela AGORA, sem esperar o Navidrome. O arquivo já foi
    // apagado do NAS, mas o Navidrome só deixa de listá-lo depois de varrer a
    // biblioteca — invalidar e refazer a busca na hora traz a faixa de volta e
    // parece que o apagar não funcionou.
    onSuccess: (_resposta, { paths, alvo }) => {
      let sobraram = 1;
      queryClient.setQueryData<{ album: Album; tracks: Track[] }>(["album", id], (atual) => {
        if (!atual) return atual;
        const restantes =
          alvo === "album" ? [] : atual.tracks.filter((faixa) => !paths.includes(faixa.path ?? ""));
        sobraram = restantes.length;
        return { ...atual, tracks: restantes };
      });
      // O álbum só sai da estante quando não sobrou faixa nenhuma: apagar UMA
      // faixa não pode fazer o álbum desaparecer da biblioteca.
      if (sobraram === 0) {
        queryClient.setQueryData<{ items: Album[] }>(["albums"], (atual) =>
          atual ? { items: atual.items.filter((item) => item.id !== id) } : atual
        );
      }
      void queryClient.invalidateQueries({ queryKey: ["library-search"] });
      void queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["album", id],
    queryFn: () => api<{ album: Album; tracks: Track[] }>(`/api/library/albums/${id}`),
  });

  if (isLoading) return <main className="flex-1 p-9 text-sm text-muted">carregando…</main>;
  if (error) return <main className="text-danger flex-1 p-9 text-sm">{(error as Error).message}</main>;
  if (!data) return null;

  const { album, tracks } = data;

  return (
    <main className="flex-1 overflow-y-auto pb-40 md:pb-0">
      <header
        className="flex flex-col items-center gap-5 px-5 py-8 text-center md:flex-row md:items-end md:gap-7 md:px-9 md:py-10 md:text-left"
        style={{ background: `linear-gradient(${corDoAlbum(album.id)}, #0A0A0B)` }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada por render */}
        <img src={album.coverUrl} alt={album.title} className="size-44 rounded-lg shadow-2xl md:size-49" />
        <div className="min-w-0">
          <p className="text-muted text-[11px] font-bold tracking-widest">ÁLBUM</p>
          <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight md:text-[44px]">{album.title}</h1>
          <p className="text-muted mt-3 text-[13px]">
            <span className="text-fg font-semibold">{album.artist}</span>
            {album.year ? ` · ${album.year}` : ""} · {album.trackCount} faixas · {mmss(album.durationSec)}
          </p>
        </div>
      </header>

      <div className="flex items-center gap-3 px-5 py-4 md:gap-4 md:px-9 md:py-5">
        <button
          type="button"
          onClick={() => play(tracks, 0, album.title)}
          className="bg-accent text-accent-ink flex items-center gap-2.5 rounded-full px-6 py-3 text-sm font-bold"
        >
          <Play className="size-4" /> Tocar
        </button>
        <button
          type="button"
          onClick={() => {
            setShuffle(true);
            play(tracks, Math.floor(Math.random() * Math.max(tracks.length, 1)), album.title);
          }}
          aria-label="Aleatório"
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <Shuffle className={state.shuffle ? "text-accent size-4" : "text-muted size-4"} />
        </button>
        <button
          type="button"
          onClick={() => alternar("album", album.id)}
          aria-label={ehFavorito("album", album.id) ? "Desfavoritar álbum" : "Favoritar álbum"}
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <Heart
            className={ehFavorito("album", album.id) ? "text-accent size-4 fill-current" : "text-muted size-4"}
          />
        </button>
        <button
          type="button"
          onClick={() => setParaPlaylist(tracks)}
          aria-label="Adicionar álbum à playlist"
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <ListPlus className="text-muted size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            // As faixas, não a pasta: o caminho de pasta que o Navidrome
            // reporta é virtual e pode não existir em disco.
            const caminhos = tracks.map((faixa) => faixa.path).filter((cada): cada is string => !!cada);
            if (caminhos.length === 0) return;
            if (
              confirm(
                `Apagar "${album.title}" do servidor? Isso remove ${caminhos.length} arquivos do NAS. Recuperável por 14 dias no backup do Volume 2.`
              )
            ) {
              apagar.mutate({ paths: caminhos, alvo: "album" }, { onSuccess: () => router.replace("/biblioteca") });
            }
          }}
          disabled={apagar.isPending || !tracks[0]?.path}
          aria-label="Apagar álbum do servidor"
          className="bg-surface grid size-10.5 place-items-center rounded-full disabled:opacity-50"
        >
          {apagar.isPending ? (
            <Loader2 className="text-muted size-4 animate-spin" />
          ) : (
            <Trash2 className="text-muted size-4" />
          )}
        </button>
      </div>

      {apagar.error && (
        // Falha de apagar tem de aparecer: sem isto o item saía da tela e ficava
        // no servidor, e o usuário só descobria na próxima varredura.
        <p className="text-danger px-5 pb-2 text-sm md:px-9">
          não deu pra apagar: {(apagar.error as Error).message}
        </p>
      )}

      <div className="px-5 pb-10 md:px-9">
        <div className="text-muted border-line flex items-center gap-4 border-b px-3 py-2 text-[11px] font-bold tracking-wider">
          <span className="w-6">#</span>
          <span className="flex-1">TÍTULO</span>
          <span>DURAÇÃO</span>
        </div>
        {tracks.map((track, position) => {
          const isCurrent = current?.id === track.id;
          return (
            <div
              key={track.id}
              className={`flex w-full items-center gap-4 rounded-md px-3 py-2.5 ${isCurrent ? "bg-elevated" : ""}`}
            >
            <button
              type="button"
              onClick={() => play(tracks, position, album.title)}
              className="flex min-w-0 flex-1 items-center gap-4 text-left"
            >
              <span className="w-6 text-[13px]">
                {isCurrent ? <AudioLines className="text-accent size-4" /> : <span className="text-muted">{track.trackNo}</span>}
              </span>
              <span className={`flex-1 truncate text-sm ${isCurrent ? "text-accent font-semibold" : ""}`}>
                {track.title}
              </span>
              <span className="text-muted text-xs">{mmss(track.durationSec)}</span>
            </button>
            <button
              type="button"
              onClick={() => alternar("track", track.id)}
              aria-label={ehFavorito("track", track.id) ? `Desfavoritar ${track.title}` : `Favoritar ${track.title}`}
              className="shrink-0"
            >
              <Heart
                className={
                  ehFavorito("track", track.id) ? "text-accent size-4 fill-current" : "text-muted hover:text-accent size-4"
                }
              />
            </button>
            <button
              type="button"
              onClick={() => setParaPlaylist([track])}
              aria-label={`Adicionar ${track.title} à playlist`}
              className="text-muted hover:text-accent shrink-0"
            >
              <Plus className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!track.path) return;
                if (confirm(`Apagar "${track.title}" do servidor? O arquivo sai do NAS.`)) {
                  apagar.mutate({ paths: [track.path], alvo: "faixa" });
                }
              }}
              disabled={!track.path || apagar.isPending}
              aria-label={`Apagar ${track.title} do servidor`}
              className="text-muted hover:text-danger shrink-0 disabled:opacity-40"
            >
              <Trash2 className="size-4" />
            </button>
            </div>
          );
        })}
      </div>
      {paraPlaylist && (
        <AddToPlaylist
          tracks={paraPlaylist}
          titulo={paraPlaylist.length === 1 ? paraPlaylist[0].title : `${album.title} · ${album.artist}`}
          onClose={() => setParaPlaylist(null)}
        />
      )}
    </main>
  );
}

/**
 * Cor do hero derivada do id do álbum: o desenho pedia gradiente puxado da
 * capa, e sem processar a imagem no cliente uma cor estável por álbum dá o
 * mesmo efeito de cada álbum ter a sua identidade.
 */
function corDoAlbum(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 360;
  return `hsl(${hash} 32% 26%)`;
}
