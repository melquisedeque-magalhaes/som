"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Loader2, Radio } from "lucide-react";
import { AlbumCard } from "@/components/AlbumCard";
import { CoverArt } from "@/components/CoverArt";
import { ReleasePicker } from "@/components/ReleasePicker";
import { api } from "@/lib/api";
import type { Album } from "@/lib/subsonic/types";
import type { MusicRequest } from "@/lib/gateway/types";

function ChegandoRow({
  request,
  onEscolher,
}: {
  request: MusicRequest;
  onEscolher: () => void;
}) {
  const failed = request.status === "failed";
  // Só faz sentido escolher versão quando o automático não resolveu.
  const podeEscolher = failed || request.status === "searching";
  return (
    <div className="bg-surface flex items-center gap-3.5 rounded-xl p-3.5">
      <CoverArt albumMbid={request.albumMbid} className="size-11.5 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">
          {request.title}
          <span className="text-muted font-normal"> · {request.artist}</span>
        </p>
        <div className="bg-line mt-1.5 h-1 w-full overflow-hidden rounded-full">
          {request.status === "searching" ? (
            <div className="bg-warn/70 h-1 w-1/3 animate-pulse rounded-full" />
          ) : (
            <div
              className={failed ? "bg-danger h-1" : "bg-accent h-1 transition-all duration-500"}
              style={{ width: `${Math.round(Math.max(request.progress, failed ? 1 : 0.03) * 100)}%` }}
            />
          )}
        </div>
        <p className={`mt-1.5 flex items-center gap-1.5 text-[11px] ${failed ? "text-danger" : "text-muted"}`}>
          {failed ? (
            <CircleAlert className="size-3 shrink-0" />
          ) : (
            <Loader2 className="text-accent size-3 shrink-0 animate-spin" />
          )}
          {request.failureReason ?? request.detail}
        </p>
      </div>
      {podeEscolher && (
        <button
          type="button"
          onClick={onEscolher}
          className="border-line text-muted hover:text-fg shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold"
        >
          escolher versão
        </button>
      )}
    </div>
  );
}

export default function HomePage() {
  const albums = useQuery({
    queryKey: ["albums"],
    queryFn: () => api<{ items: Album[] }>("/api/library/albums"),
  });

  const requests = useQuery({
    queryKey: ["requests"],
    queryFn: () => api<{ requests: MusicRequest[] }>("/api/requests"),
    // Pedido em andamento muda de estado sozinho; sem isso a tela mente.
    refetchInterval: 15_000,
  });

  const chegando = requests.data?.requests ?? [];
  // Enquanto os pedidos carregam a seção não existe, e a Home parecia vazia
  // por vários segundos — o /requests passa pelo túnel e pelo Lidarr.
  const carregandoPedidos = requests.isLoading;
  const [escolhendo, setEscolhendo] = useState<MusicRequest | null>(null);

  return (
    <main className="flex-1 overflow-y-auto px-5 pt-5 pb-40 md:px-9 md:py-7 md:pb-7">
      <h1 className="text-[22px] font-bold tracking-tight md:text-[26px]">Boa noite, Melqui</h1>
      <p className="text-muted mt-1 text-[13px]">
        {albums.data ? `${albums.data.items.length} álbuns na biblioteca` : "carregando sua biblioteca"}
        {chegando.length > 0 ? ` · ${chegando.length} chegando` : ""}
      </p>

      {(chegando.length > 0 || carregandoPedidos) && (
        <section className="mt-8">
          <div className="flex items-center gap-2.5">
            <Radio className="text-warn size-4.5" />
            <h2 className="text-base font-bold">Chegando</h2>
            {carregandoPedidos && <Loader2 className="text-muted size-3.5 animate-spin" />}
          </div>
          <div className="mt-3.5 flex flex-col gap-2">
            {/* O /requests consulta o indexer e leva 10-20s. Sem dizer isso, o
                esqueleto parado parece tela travada. */}
            {carregandoPedidos && (
              <p className="text-muted text-xs">
                conferindo com o Lidarr — leva alguns segundos
              </p>
            )}
            {carregandoPedidos &&
              [0, 1].map((slot) => (
                <div key={slot} className="bg-surface flex animate-pulse items-center gap-3.5 rounded-xl p-3.5">
                  <div className="bg-elevated size-11.5 shrink-0 rounded-md" />
                  <div className="flex-1">
                    <div className="bg-elevated h-3 w-52 rounded" />
                    <div className="bg-line mt-2.5 h-1 w-full rounded-full" />
                    <div className="bg-elevated mt-2 h-2 w-32 rounded" />
                  </div>
                </div>
              ))}
            {chegando.map((request) => (
              <ChegandoRow
                key={request.id}
                request={request}
                onEscolher={() => setEscolhendo(request)}
              />
            ))}
          </div>
        </section>
      )}

      <h2 className="mt-8 text-base font-bold">Na sua biblioteca</h2>
      {albums.error && <p className="text-danger mt-3 text-sm">{(albums.error as Error).message}</p>}
      {albums.isLoading && <p className="text-muted mt-3 text-sm">carregando…</p>}
      {albums.data?.items.length === 0 && (
        <p className="text-muted mt-3 text-sm">
          biblioteca vazia — use <span className="text-accent font-semibold">Buscar</span> para pedir seu primeiro álbum
        </p>
      )}
      <div className="mt-3.5 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
        {albums.data?.items.map((album) => (
          <AlbumCard key={album.id} album={album} />
        ))}
      </div>

      {escolhendo && (
        <ReleasePicker
          albumId={escolhendo.id}
          title={`${escolhendo.title} · ${escolhendo.artist}`}
          onClose={() => setEscolhendo(null)}
        />
      )}
    </main>
  );
}
