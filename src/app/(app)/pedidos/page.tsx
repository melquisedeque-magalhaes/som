"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, Check, CircleAlert, FolderInput, Loader2, Radar } from "lucide-react";
import { api } from "@/lib/api";
import { CoverArt } from "@/components/CoverArt";
import { ReleasePicker } from "@/components/ReleasePicker";
import type { MusicRequest, RequestStatus } from "@/lib/gateway/types";

type Aba = "andamento" | "concluidos" | "falhados";

const APARENCIA: Record<
  RequestStatus,
  { icone: typeof Radar; cor: string; fundo: string; rotulo: string }
> = {
  searching: { icone: Radar, cor: "text-warn", fundo: "bg-warn/15", rotulo: "buscando" },
  downloading: { icone: ArrowDownToLine, cor: "text-accent", fundo: "bg-accent/15", rotulo: "baixando" },
  importing: { icone: FolderInput, cor: "text-accent", fundo: "bg-accent/15", rotulo: "importando" },
  done: { icone: Check, cor: "text-accent", fundo: "bg-accent/15", rotulo: "na biblioteca" },
  failed: { icone: CircleAlert, cor: "text-danger", fundo: "bg-danger/15", rotulo: "sem fonte" },
};

function pertence(aba: Aba, status: RequestStatus): boolean {
  if (aba === "concluidos") return status === "done";
  if (aba === "falhados") return status === "failed";
  return status === "searching" || status === "downloading" || status === "importing";
}

export default function PedidosPage() {
  const [aba, setAba] = useState<Aba>("andamento");
  const [escolhendo, setEscolhendo] = useState<MusicRequest | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["requests", "todos"],
    queryFn: () => api<{ requests: MusicRequest[] }>("/api/requests?all=1"),
    refetchInterval: 20_000,
  });

  const todos = data?.requests ?? [];
  const contagem = {
    andamento: todos.filter((r) => pertence("andamento", r.status)).length,
    concluidos: todos.filter((r) => pertence("concluidos", r.status)).length,
    falhados: todos.filter((r) => pertence("falhados", r.status)).length,
  };
  const visiveis = todos.filter((r) => pertence(aba, r.status));

  return (
    <main className="flex-1 overflow-y-auto px-5 pt-5 pb-40 md:px-9 md:py-7 md:pb-7">
      <h1 className="text-[22px] font-bold tracking-tight md:text-[26px]">Pedidos</h1>
      <p className="text-muted mt-1 text-[13px]">o que você pediu e onde cada um está</p>

      <div className="mt-5 -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        {(
          [
            ["andamento", `Em andamento · ${contagem.andamento}`],
            ["concluidos", `Concluídos · ${contagem.concluidos}`],
            ["falhados", `Falhados · ${contagem.falhados}`],
          ] as const
        ).map(([chave, rotulo]) => (
          <button
            key={chave}
            type="button"
            onClick={() => setAba(chave)}
            className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold ${
              aba === chave ? "bg-accent text-accent-ink" : "bg-surface border-line text-muted border"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {isLoading && (
        <p className="text-muted mt-6 flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" /> carregando pedidos…
        </p>
      )}
      {error && <p className="text-danger mt-6 text-sm">{(error as Error).message}</p>}
      {!isLoading && visiveis.length === 0 && (
        <p className="text-muted mt-6 text-sm">nada nesta aba</p>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {visiveis.map((request) => {
          const { icone: Icone, cor, fundo, rotulo } = APARENCIA[request.status];
          const falhou = request.status === "failed";
          const emAndamento = pertence("andamento", request.status);
          return (
            <div key={request.id} className="bg-surface flex items-center gap-3.5 rounded-xl p-3.5">
              <CoverArt albumMbid={request.albumMbid} className="size-12.5 shrink-0 rounded-md" />

              <div className="min-w-0 flex-1">
                {/* Título e artista em linhas separadas: na mesma linha o
                    truncate come um dos dois inteiro no celular — o pedido
                    aparecia como "Gabriela Rocha · ...". */}
                <p className="truncate text-sm font-semibold">{request.title}</p>
                <p className="text-muted truncate text-xs">{request.artist}</p>
                {request.status !== "done" && (
                  <div className="bg-line mt-2 h-1 w-full overflow-hidden rounded-full">
                    {request.status === "searching" ? (
                      <div className="bg-warn/70 h-1 w-1/3 animate-pulse rounded-full" />
                    ) : (
                      <div
                        className={`h-1 transition-all duration-500 ${falhou ? "bg-danger" : "bg-accent"}`}
                        style={{ width: `${Math.round(Math.max(request.progress, falhou ? 1 : 0.03) * 100)}%` }}
                      />
                    )}
                  </div>
                )}
                <p className={`mt-1.5 text-[11px] ${falhou ? "text-danger" : "text-muted"}`}>
                  {request.failureReason ?? request.detail}
                </p>
              </div>

              <span
                className={`hidden shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold sm:flex ${fundo} ${cor}`}
              >
                <Icone className={`size-3.5 ${emAndamento && !falhou ? "animate-pulse" : ""}`} />
                {rotulo}
              </span>

              {(falhou || request.status === "searching") && (
                <button
                  type="button"
                  onClick={() => setEscolhendo(request)}
                  className="border-line text-muted hover:text-fg shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold"
                >
                  escolher versão
                </button>
              )}
            </div>
          );
        })}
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
