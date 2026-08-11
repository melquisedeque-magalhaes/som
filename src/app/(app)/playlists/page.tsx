"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { PlaylistMosaic } from "@/components/PlaylistMosaic";
import type { Playlist } from "@/lib/subsonic/types";

function duracao(segundos: number): string {
  const horas = Math.floor(segundos / 3600);
  const minutos = Math.round((segundos % 3600) / 60);
  return horas > 0 ? `${horas}h${String(minutos).padStart(2, "0")}` : `${minutos} min`;
}

export default function PlaylistsPage() {
  const [nome, setNome] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["playlists"],
    queryFn: () => api<{ items: Playlist[] }>("/api/playlists"),
  });

  const criar = useMutation({
    mutationFn: (nomeNovo: string) =>
      api<{ playlist: Playlist | null }>("/api/playlists", {
        method: "POST",
        body: JSON.stringify({ name: nomeNovo }),
      }),
    onSuccess: () => {
      setNome("");
      void queryClient.invalidateQueries({ queryKey: ["playlists"] });
    },
  });

  return (
    <main className="flex-1 overflow-y-auto px-5 pt-5 pb-40 md:px-9 md:py-7 md:pb-7">
      <h1 className="text-[22px] font-bold tracking-tight md:text-[26px]">Playlists</h1>
      <p className="text-muted mt-1 text-[13px]">ficam guardadas no seu Navidrome, não aqui</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (nome.trim()) criar.mutate(nome);
        }}
        className="mt-5 flex gap-2"
      >
        <input
          value={nome}
          onChange={(event) => setNome(event.target.value)}
          placeholder="Nome da playlist nova"
          aria-label="Nome da playlist"
          className="bg-elevated border-line min-w-0 flex-1 rounded-lg border px-3.5 py-2.5 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={criar.isPending || !nome.trim()}
          className="bg-accent text-accent-ink flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-bold disabled:opacity-60"
        >
          {criar.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-4" />}
          Criar
        </button>
      </form>
      {criar.error && <p className="text-danger mt-2 text-sm">{(criar.error as Error).message}</p>}

      {isLoading && (
        <p className="text-muted mt-6 flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> carregando…
        </p>
      )}
      {error && <p className="text-danger mt-6 text-sm">{(error as Error).message}</p>}
      {!isLoading && (data?.items.length ?? 0) === 0 && (
        <p className="text-muted mt-6 text-sm">nenhuma playlist ainda — crie a primeira acima</p>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
        {data?.items.map((playlist) => (
          <Link key={playlist.id} href={`/playlists/${playlist.id}`} className="bg-surface w-full rounded-xl p-3 md:w-52">
            <PlaylistMosaic coverUrls={playlist.coverUrls} className="aspect-square w-full rounded-lg" />
            <p className="mt-3 truncate text-[13px] font-semibold">{playlist.name}</p>
            <p className="text-muted mt-1 truncate text-xs">
              {playlist.trackCount} {playlist.trackCount === 1 ? "faixa" : "faixas"}
              {playlist.durationSec > 0 ? ` · ${duracao(playlist.durationSec)}` : ""}
            </p>
          </Link>
        ))}
      </div>
    </main>
  );
}
