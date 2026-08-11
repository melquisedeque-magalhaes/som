"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Info, Loader2, TriangleAlert, Users } from "lucide-react";
import { api } from "@/lib/api";
import { duracao, qualidade } from "@/lib/tracks/format";
import type { Suggestion, TrackCandidate, TrackDownload, TrackSearchView } from "@/lib/gateway/types";

const POLL_SEARCH_MS = 2500;
const POLL_DOWNLOAD_MS = 4000;

/**
 * Pedir MÚSICA — o que o Lidarr não sabe fazer.
 *
 * O catálogo do Lidarr é o MusicBrainz: artista e álbum. Faixa solta não
 * existe como pedido lá, então quem responde aqui é o Soulseek, buscando por
 * nome de arquivo em quem está online. A faixa cai na biblioteca sem passar
 * pelo Lidarr, e o Navidrome indexa pelas tags do próprio arquivo.
 */
export function TrackRequest({ query }: { query: string }) {
  const queryClient = useQueryClient();
  const [pedidas, setPedidas] = useState<string[]>([]);
  const importadas = useRef(new Set<string>());
  // Busca mais curta que o usuário aceitou tentar; zera quando ele digita outra
  // coisa, senão a sugestão antiga sequestraria a busca nova.
  const [encurtada, setEncurtada] = useState<string | null>(null);
  useEffect(() => setEncurtada(null), [query]);

  const alvo = encurtada ?? query;

  // A busca do Soulseek só existe depois de aberta; este passo devolve o id.
  const abertura = useQuery({
    queryKey: ["track-search-open", alvo],
    queryFn: () =>
      api<{ searchId: string; term: string; corrected: Suggestion | null }>("/api/tracks/search", {
        method: "POST",
        body: JSON.stringify({ q: alvo }),
      }),
    enabled: alvo.length > 1,
    // Abrir de novo custaria mais 30s de espera pelo mesmo resultado.
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    retry: false,
  });

  const searchId = abertura.data?.searchId;

  const busca = useQuery({
    queryKey: ["track-search", searchId],
    queryFn: () => api<TrackSearchView>(`/api/tracks/search/${searchId}`),
    enabled: Boolean(searchId),
    // Para de perguntar quando o Soulseek fecha a busca; enquanto isso o
    // contador de arquivos é a única coisa que se move na tela.
    refetchInterval: (consulta) => (consulta.state.data?.complete ? false : POLL_SEARCH_MS),
    staleTime: Infinity,
  });

  const baixar = useMutation({
    mutationFn: (track: TrackCandidate) =>
      api<{ queued: string }>("/api/tracks/download", {
        method: "POST",
        body: JSON.stringify({ id: track.id, searchId }),
      }),
    onSuccess: (_resposta, track) => setPedidas((atual) => [...atual, track.id]),
  });

  const downloads = useQuery({
    queryKey: ["track-downloads"],
    queryFn: () => api<{ downloads: TrackDownload[] }>("/api/tracks/downloads"),
    enabled: pedidas.length > 0,
    refetchInterval: POLL_DOWNLOAD_MS,
  });

  const trazer = useMutation({
    mutationFn: () => api<{ moved: number }>("/api/tracks/downloads", { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["library-search"] });
      void queryClient.invalidateQueries({ queryKey: ["albums"] });
    },
  });

  // O gateway move a faixa sozinho quando o download termina, mas ele pode ter
  // reiniciado no meio; chamar aqui é idempotente e garante que o que terminou
  // aparece na biblioteca. Uma vez por faixa, senão o efeito vira laço.
  const prontas = (downloads.data?.downloads ?? []).filter((item) => item.done);
  // A lista é recriada a cada render; a dependência é o CONTEÚDO dela, senão o
  // efeito dispara para sempre e martela o gateway.
  const prontasKey = prontas.map((item) => item.title).join("|");
  const trazerRef = useRef(trazer.mutate);
  trazerRef.current = trazer.mutate;

  useEffect(() => {
    const novas = prontasKey.split("|").filter((titulo) => titulo && !importadas.current.has(titulo));
    if (novas.length === 0) return;
    for (const titulo of novas) importadas.current.add(titulo);
    trazerRef.current();
  }, [prontasKey]);

  const emAndamento = (downloads.data?.downloads ?? []).filter((item) => !item.done && !item.failed);

  return (
    <div className="mt-4">
      <div className="bg-elevated/50 border-line text-muted flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs">
        <Info className="size-3.5 shrink-0" />
        Busca faixa por nome de arquivo no Soulseek — leva ~30s e não passa pelo Lidarr.
      </div>

      {(emAndamento.length > 0 || prontas.length > 0) && (
        <section className="mt-5">
          <h2 className="text-muted text-[11px] font-bold tracking-widest">SEUS DOWNLOADS</h2>
          <div className="mt-2 flex flex-col gap-2">
            {[...emAndamento, ...prontas].map((item) => (
              <div key={item.title} className="bg-surface flex items-center gap-3 rounded-xl p-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{item.title}</span>
                  <span className="text-muted text-xs">{item.done ? "na biblioteca" : `${item.percent}%`}</span>
                </span>
                {item.done ? (
                  <Check className="text-accent size-4 shrink-0" />
                ) : (
                  <Loader2 className="text-warn size-4 shrink-0 animate-spin" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {alvo.length < 2 && (
        <p className="text-muted mt-6 text-sm">
          escreva o nome da música — 2 ou 3 palavras do título acham mais que o título inteiro
        </p>
      )}

      {abertura.data?.corrected && (
        <p className="text-muted mt-6 text-[13px]">
          entendi <span className="text-fg font-semibold">{abertura.data.corrected.title}</span>
          {abertura.data.corrected.artist && <> · {abertura.data.corrected.artist}</>}
        </p>
      )}

      {abertura.data && abertura.data.term !== alvo.trim().toLowerCase() && (
        <p className="text-muted mt-2 text-xs">
          buscando por <span className="text-fg font-semibold">{abertura.data.term}</span> — no Soulseek
          cada palavra tem de estar no nome do arquivo, então palavra a mais tira resultado
        </p>
      )}

      {(abertura.isPending && alvo.length > 1) || (busca.data && !busca.data.complete) ? (
        <p className="text-muted mt-3 flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" />
          procurando no Soulseek…
          {busca.data ? ` ${busca.data.found} arquivos até agora` : ""}
        </p>
      ) : null}

      {(abertura.error || busca.error) && (
        <p className="text-danger mt-6 text-sm">{((abertura.error ?? busca.error) as Error).message}</p>
      )}
      {baixar.error && (
        <p className="text-danger mt-3 text-sm">não deu pra baixar: {(baixar.error as Error).message}</p>
      )}

      {busca.data?.complete && busca.data.tracks.length === 0 && (
        <div className="mt-6 flex items-start gap-2.5 text-sm">
          <TriangleAlert className="text-warn mt-0.5 size-4 shrink-0" />
          <div className="text-muted">
            <p>
              ninguém online tem essa faixa com <span className="text-fg font-semibold">todas</span> essas
              palavras no nome do arquivo.
            </p>
            {busca.data.suggestion ? (
              <button
                type="button"
                onClick={() => setEncurtada(busca.data.suggestion ?? null)}
                className="bg-surface border-line mt-2.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold"
              >
                tentar só “{busca.data.suggestion}”
              </button>
            ) : (
              <p className="mt-1">
                o Soulseek é gente compartilhando pasta: artista pouco conhecido às vezes não está lá.
                Tente outro trecho do título, ou de novo mais tarde.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {busca.data?.tracks.map((track) => {
          const pedida = pedidas.includes(track.id);
          const ocupada = baixar.isPending && baixar.variables?.id === track.id;
          return (
            <div key={track.id} className="bg-surface flex items-center gap-3.5 rounded-xl p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{track.title}</p>
                <p className="text-muted truncate text-xs">
                  {qualidade(track)} · {track.sizeMb} MB
                  {track.seconds ? ` · ${duracao(track.seconds)}` : ""} · {track.folder}
                </p>
                {track.queueLength > 0 && (
                  <p className="text-muted mt-0.5 flex items-center gap-1 text-[11px]">
                    <Users className="size-3" /> {track.queueLength} na fila deste usuário
                  </p>
                )}
              </div>

              {pedida ? (
                <span className="text-warn bg-warn/15 flex w-30 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold">
                  <Loader2 className="size-3.5 animate-spin" /> Baixando
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => baixar.mutate(track)}
                  disabled={ocupada}
                  className="bg-accent text-accent-ink flex w-30 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold disabled:opacity-70"
                >
                  {ocupada ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> pedindo…
                    </>
                  ) : (
                    <>
                      <Download className="size-3.5" /> Baixar
                    </>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
