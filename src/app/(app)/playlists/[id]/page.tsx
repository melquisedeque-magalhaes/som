"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines, Check, Loader2, Pencil, Play, Shuffle, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { usePlayer } from "@/components/player/PlayerProvider";
import { PlaylistMosaic } from "@/components/PlaylistMosaic";
import type { Playlist, Track } from "@/lib/subsonic/types";

function mmss(total: number): string {
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(Math.floor(total % 60)).padStart(2, "0")}`;
}

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { play, current, setShuffle } = usePlayer();
  const [renomeando, setRenomeando] = useState(false);
  const [nome, setNome] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["playlist", id],
    queryFn: () => api<{ playlist: Playlist; tracks: Track[] }>(`/api/playlists/${id}`),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ["playlist", id] });
    void queryClient.invalidateQueries({ queryKey: ["playlists"] });
  };

  const renomear = useMutation({
    mutationFn: (novo: string) =>
      api(`/api/playlists/${id}`, { method: "PATCH", body: JSON.stringify({ name: novo }) }),
    onSuccess: () => {
      setRenomeando(false);
      invalidar();
    },
  });

  const remover = useMutation({
    mutationFn: (index: number) =>
      api(`/api/playlists/${id}`, { method: "PATCH", body: JSON.stringify({ removeIndex: index }) }),
    onSuccess: invalidar,
  });

  const apagar = useMutation({
    mutationFn: () => api(`/api/playlists/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["playlists"] });
      router.replace("/playlists");
    },
  });

  if (isLoading) return <main className="text-muted flex-1 p-9 text-sm">carregando…</main>;
  if (error) return <main className="text-danger flex-1 p-9 text-sm">{(error as Error).message}</main>;
  if (!data) return null;

  const { playlist, tracks } = data;

  return (
    <main className="flex-1 overflow-y-auto pb-40 md:pb-0">
      <header
        className="flex flex-col items-center gap-5 px-5 py-8 text-center md:flex-row md:items-end md:gap-7 md:px-9 md:py-10 md:text-left"
        style={{ background: "linear-gradient(#1F4A46, #0A0A0B)" }}
      >
        <PlaylistMosaic coverUrls={playlist.coverUrls} className="size-44 rounded-lg shadow-2xl md:size-49" />
        <div className="min-w-0">
          <p className="text-muted text-[11px] font-bold tracking-widest">PLAYLIST</p>
          {renomeando ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (nome.trim()) renomear.mutate(nome);
              }}
              className="mt-3 flex gap-2"
            >
              <input
                value={nome}
                onChange={(event) => setNome(event.target.value)}
                aria-label="Novo nome"
                className="bg-elevated border-line rounded-lg border px-3 py-2 text-lg font-bold outline-none"
              />
              <button type="submit" aria-label="Salvar" className="bg-accent text-accent-ink rounded-lg px-3">
                <Check className="size-4" />
              </button>
              <button type="button" onClick={() => setRenomeando(false)} aria-label="Cancelar" className="text-muted px-2">
                <X className="size-4" />
              </button>
            </form>
          ) : (
            <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight md:text-[44px]">
              {playlist.name}
            </h1>
          )}
          <p className="text-muted mt-3 text-[13px]">
            criada por você · {playlist.trackCount} {playlist.trackCount === 1 ? "faixa" : "faixas"}
            {playlist.durationSec > 0 ? ` · ${mmss(playlist.durationSec)}` : ""}
          </p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3 px-5 py-4 md:gap-4 md:px-9 md:py-5">
        <button
          type="button"
          onClick={() => tracks.length > 0 && play(tracks, 0, playlist.name)}
          disabled={tracks.length === 0}
          className="bg-accent text-accent-ink flex items-center gap-2.5 rounded-full px-6 py-3 text-sm font-bold disabled:opacity-50"
        >
          <Play className="size-4" /> Tocar
        </button>
        <button
          type="button"
          onClick={() => {
            if (tracks.length === 0) return;
            setShuffle(true);
            play(tracks, Math.floor(Math.random() * tracks.length), playlist.name);
          }}
          aria-label="Aleatório"
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <Shuffle className="text-muted size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setNome(playlist.name);
            setRenomeando(true);
          }}
          aria-label="Renomear"
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <Pencil className="text-muted size-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (confirm(`Apagar a playlist "${playlist.name}"? As músicas continuam na biblioteca.`)) {
              apagar.mutate();
            }
          }}
          aria-label="Apagar playlist"
          className="bg-surface grid size-10.5 place-items-center rounded-full"
        >
          <Trash2 className="text-muted size-4" />
        </button>
      </div>

      <div className="px-5 pb-10 md:px-9">
        {tracks.length === 0 && (
          <p className="text-muted text-sm">
            playlist vazia — abra um álbum e use o menu da faixa para adicionar
          </p>
        )}
        {tracks.map((track, index) => {
          const tocando = current?.id === track.id;
          return (
            <div
              key={`${track.id}-${index}`}
              className={`group flex items-center gap-4 rounded-md px-3 py-2.5 ${tocando ? "bg-elevated" : ""}`}
            >
              <button
                type="button"
                onClick={() => play(tracks, index, playlist.name)}
                className="flex min-w-0 flex-1 items-center gap-4 text-left"
              >
                <span className="w-6 text-[13px]">
                  {tocando ? (
                    <AudioLines className="text-accent size-4" />
                  ) : (
                    <span className="text-muted">{index + 1}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm ${tocando ? "text-accent font-semibold" : ""}`}>
                    {track.title}
                  </span>
                  <span className="text-muted block truncate text-xs">{track.artist}</span>
                </span>
              </button>
              <span className="text-muted text-xs">{mmss(track.durationSec)}</span>
              <button
                type="button"
                onClick={() => remover.mutate(index)}
                disabled={remover.isPending}
                aria-label={`Remover ${track.title}`}
                className="text-muted hover:text-danger shrink-0"
              >
                {remover.isPending && remover.variables === index ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <X className="size-4" />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </main>
  );
}
