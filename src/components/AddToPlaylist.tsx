"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import type { Playlist, Track } from "@/lib/subsonic/types";

/**
 * Adiciona uma faixa (ou o álbum inteiro) a uma playlist existente ou nova.
 * As playlists vivem no Navidrome, então isto é só UI sobre a API Subsonic.
 */
export function AddToPlaylist({
  tracks,
  titulo,
  onClose,
}: {
  tracks: Track[];
  titulo: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [nomeNovo, setNomeNovo] = useState("");
  const [pronto, setPronto] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["playlists"],
    queryFn: () => api<{ items: Playlist[] }>("/api/playlists"),
  });

  const invalidar = (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: ["playlists"] });
    if (id) void queryClient.invalidateQueries({ queryKey: ["playlist", id] });
  };

  const adicionar = useMutation({
    mutationFn: async (playlist: Playlist) => {
      // Uma chamada com todas as faixas: chamadas em sequência fazem o
      // Navidrome perder faixas, uma atualização sobrescrevendo a outra.
      await api(`/api/playlists/${playlist.id}`, {
        method: "PATCH",
        body: JSON.stringify({ addTrackIds: tracks.map((track) => track.id) }),
      });
      return playlist;
    },
    onSuccess: (playlist) => {
      setPronto(playlist.id);
      invalidar(playlist.id);
    },
  });

  const criarCom = useMutation({
    mutationFn: (nome: string) =>
      api<{ playlist: Playlist | null }>("/api/playlists", {
        method: "POST",
        body: JSON.stringify({ name: nome, trackIds: tracks.map((track) => track.id) }),
      }),
    onSuccess: (resposta) => {
      setNomeNovo("");
      setPronto(resposta.playlist?.id ?? "nova");
      invalidar(resposta.playlist?.id);
    },
  });

  const ocupado = adicionar.isPending || criarCom.isPending;

  return (
    <div className="bg-bg/80 fixed inset-0 z-50 grid place-items-center p-6">
      <div className="bg-surface border-line w-full max-w-md rounded-2xl border p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold">Adicionar à playlist</h2>
            <p className="text-muted mt-1 truncate text-[13px]">{titulo}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-muted">
            <X className="size-5" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (nomeNovo.trim()) criarCom.mutate(nomeNovo.trim());
          }}
          className="mt-5 flex gap-2"
        >
          <input
            value={nomeNovo}
            onChange={(event) => setNomeNovo(event.target.value)}
            placeholder="Criar playlist nova"
            aria-label="Nome da playlist nova"
            className="bg-elevated border-line min-w-0 flex-1 rounded-lg border px-3 py-2.5 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={ocupado || !nomeNovo.trim()}
            className="bg-accent text-accent-ink flex items-center gap-1.5 rounded-full px-4 text-[13px] font-bold disabled:opacity-60"
          >
            <Plus className="size-4" /> Criar
          </button>
        </form>

        {isLoading && (
          <p className="text-muted mt-5 flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" /> carregando playlists…
          </p>
        )}
        {(adicionar.error || criarCom.error) && (
          <p className="text-danger mt-3 text-sm">
            {((adicionar.error ?? criarCom.error) as Error).message}
          </p>
        )}

        <div className="mt-4 flex max-h-64 flex-col gap-1 overflow-y-auto">
          {(data?.items ?? []).map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              onClick={() => adicionar.mutate(playlist)}
              disabled={ocupado}
              className="hover:bg-elevated flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left disabled:opacity-60"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm">{playlist.name}</span>
                <span className="text-muted text-[11px]">{playlist.trackCount} faixas</span>
              </span>
              {pronto === playlist.id ? (
                <Check className="text-accent size-4 shrink-0" />
              ) : adicionar.isPending && adicionar.variables?.id === playlist.id ? (
                <Loader2 className="size-4 shrink-0 animate-spin" />
              ) : (
                <Plus className="text-muted size-4 shrink-0" />
              )}
            </button>
          ))}
        </div>

        {pronto && (
          <p className="text-accent mt-4 text-[13px] font-semibold">
            {tracks.length === 1 ? "faixa adicionada" : `${tracks.length} faixas adicionadas`}
          </p>
        )}
      </div>
    </div>
  );
}
