"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Download, Loader2, X } from "lucide-react";
import { api } from "@/lib/api";
import type { ReleaseOption } from "@/lib/gateway/types";

/**
 * Escolha manual da versão a baixar.
 *
 * O casamento automático procura o título canônico do MusicBrainz e não acha as
 * pastas do Soulseek, que têm nome livre — existem 17 pastas de álbum da Aline
 * Barros que o plugin ignora. Aqui o usuário vê o que existe e decide.
 */
export function ReleasePicker({
  albumId,
  title,
  onClose,
}: {
  albumId: string;
  title: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["releases", albumId],
    queryFn: () => api<{ releases: ReleaseOption[] }>(`/api/releases?albumId=${albumId}`),
  });

  const grab = useMutation({
    mutationFn: (release: ReleaseOption) =>
      api<{ grabbed: string }>("/api/releases/grab", {
        method: "POST",
        body: JSON.stringify({ albumId: Number(albumId), guid: release.guid }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["requests"] });
      onClose();
    },
  });

  const releases = data?.releases ?? [];
  const usable = releases.filter((release) => release.approved);
  const blocked = releases.filter((release) => !release.approved);

  return (
    <div className="bg-bg/80 fixed inset-0 z-50 grid place-items-center p-6">
      <div className="bg-surface border-line max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded-2xl border p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Escolher versão</h2>
            <p className="text-muted mt-1 text-[13px]">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="text-muted">
            <X className="size-5" />
          </button>
        </div>

        {isLoading && (
          <p className="text-muted mt-6 flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" /> procurando versões no Soulseek… isso leva alguns segundos
          </p>
        )}
        {error && <p className="text-danger mt-6 text-sm">{(error as Error).message}</p>}
        {grab.error && <p className="text-danger mt-3 text-sm">{(grab.error as Error).message}</p>}

        {!isLoading && releases.length === 0 && (
          <p className="text-muted mt-6 text-sm">nenhuma versão encontrada agora — tente de novo em alguns minutos</p>
        )}

        {usable.length > 0 && (
          <section className="mt-6">
            <h3 className="text-muted text-[11px] font-bold tracking-widest">DISPONÍVEIS</h3>
            <div className="mt-2 flex flex-col gap-2">
              {usable.map((release) => (
                <div key={release.guid} className="bg-elevated flex items-center gap-3 rounded-lg p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px]">{release.title}</p>
                    <p className="text-muted mt-0.5 text-[11px]">
                      {release.quality} · {release.sizeMb} MB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => grab.mutate(release)}
                    disabled={grab.isPending}
                    className="bg-accent text-accent-ink flex w-28 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold disabled:opacity-70"
                  >
                    {grab.isPending && grab.variables?.guid === release.guid ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" /> baixando
                      </>
                    ) : (
                      <>
                        <Download className="size-3.5" /> Baixar
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {blocked.length > 0 && (
          <section className="mt-6">
            <h3 className="text-muted text-[11px] font-bold tracking-widest">
              O LIDARR RECUSOU ESTAS ({blocked.length})
            </h3>
            <p className="text-muted mt-1 text-[11px]">
              Quase sempre é o nome da pasta que não casa com o álbum, não a qualidade do arquivo. Você pode
              forçar — é para isso que esta tela existe.
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {blocked.map((release) => (
                <div key={release.guid} className="bg-elevated/60 flex items-center gap-3 rounded-lg p-3">
                  <CircleAlert className="text-muted mt-0.5 size-3.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs">{release.title}</p>
                    <p className="text-muted mt-0.5 text-[11px]">
                      {release.quality} · {release.sizeMb} MB
                    </p>
                    <p className="text-danger/80 mt-0.5 text-[11px]">{release.rejection}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => grab.mutate(release)}
                    disabled={grab.isPending}
                    className="border-line text-fg hover:border-accent flex w-32 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-70"
                  >
                    {grab.isPending && grab.variables?.guid === release.guid ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" /> baixando
                      </>
                    ) : (
                      "Baixar assim"
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
