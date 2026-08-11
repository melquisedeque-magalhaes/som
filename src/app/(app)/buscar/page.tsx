"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Info, Loader2, Play, Search } from "lucide-react";
import { api } from "@/lib/api";
import { CoverArt } from "@/components/CoverArt";
import { usePlayer } from "@/components/player/PlayerProvider";
import { AlbumCard } from "@/components/AlbumCard";
import { TrackRequest } from "@/components/TrackRequest";
import { SearchSuggestions } from "@/components/SearchSuggestions";
import type { CatalogAlbum } from "@/lib/catalog/state";
import type { Album, Artist, Track } from "@/lib/subsonic/types";

type CatalogResponse = { albums: CatalogAlbum[] };
type BibliotecaResponse = { tracks: Track[]; albums: Album[]; artists: Artist[] };
type Aba = "biblioteca" | "musica" | "catalogo";

export default function BuscarPage() {
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [aba, setAba] = useState<Aba>("biblioteca");
  const queryClient = useQueryClient();
  const { play } = usePlayer();

  // Busca no que você já tem: faixa, álbum e artista. É esta aba que responde
  // "quero ouvir aquela música", enquanto a outra pede coisa nova.
  const biblioteca = useQuery({
    queryKey: ["library-search", query],
    queryFn: () => api<BibliotecaResponse>(`/api/library/search?q=${encodeURIComponent(query)}`),
    enabled: query.length > 1 && aba === "biblioteca",
  });

  const { data, isFetching, error } = useQuery({
    queryKey: ["catalog", query],
    queryFn: () => api<CatalogResponse>(`/api/catalog/search?q=${encodeURIComponent(query)}`),
    enabled: query.length > 1 && aba === "catalogo",
  });

  const request = useMutation({
    mutationFn: (album: CatalogAlbum) =>
      api<{ id: string }>("/api/requests", {
        method: "POST",
        body: JSON.stringify({ albumMbid: album.mbid, artistMbid: album.artistMbid, title: album.title }),
      }),
    // O pedido leva alguns segundos (passa pelo túnel e pelo Lidarr) e o
    // refetch depois é ainda mais lento porque bate no indexer. Sem marcar o
    // álbum na hora, o clique parece não ter feito nada.
    onMutate: (album) => {
      const key = ["catalog", query];
      const previous = queryClient.getQueryData<CatalogResponse>(key);
      queryClient.setQueryData<CatalogResponse>(key, (current) =>
        current
          ? {
              albums: current.albums.map((item) =>
                item.mbid === album.mbid ? { ...item, state: "requested" as const } : item
              ),
            }
          : current
      );
      return { previous, key };
    },
    onError: (_error, _album, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    // Não invalida a busca de catálogo: depois que o álbum entra no Lidarr, o
    // /search dele devolve um resultado diferente e o item PEDIDO desaparece da
    // lista — o usuário clica e o card sai da tela. O estado otimista já
    // mostra "Chegando"; quem acompanha o progresso de verdade é a Home.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["requests"] });
    },
  });

  // Só o álbum clicado fica ocupado — antes `isPending` travava a lista toda.
  const pendingMbid = request.isPending ? request.variables?.mbid : null;

  return (
    <main className="flex-1 overflow-y-auto px-5 pt-5 pb-40 md:px-9 md:py-7 md:pb-7">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(term);
        }}
        className="bg-elevated border-accent flex items-center gap-3 rounded-xl border px-4 py-3.5"
      >
        <Search className="text-accent size-5" />
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Buscar música, álbum ou artista"
          aria-label="Buscar"
          className="flex-1 bg-transparent text-[15px] font-medium outline-none"
        />
      </form>

      <div className="mt-4 -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        {(
          [
            ["biblioteca", "Na sua biblioteca"],
            ["musica", "Pedir música"],
            ["catalogo", "Pedir álbum"],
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

      {aba === "catalogo" && (
        <div className="bg-elevated/50 border-line text-muted mt-4 flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs">
          <Info className="size-3.5 shrink-0" />
          Álbum inteiro pelo catálogo do Lidarr, em MP3 320 ou melhor. Para uma música só, use a aba
          ao lado.
        </div>
      )}

      {aba === "musica" && (
        <>
          {/* A sugestão fica presa ao que está sendo DIGITADO, não ao que foi
              buscado: ela existe para corrigir o termo antes de gastar os ~30s
              da busca no Soulseek. */}
          <SearchSuggestions
            term={term}
            visivel={term.trim() !== query.trim()}
            onPick={(titulo) => {
              setTerm(titulo);
              setQuery(titulo);
            }}
          />
          <TrackRequest query={query} />
        </>
      )}

      {aba === "biblioteca" && (
        <div className="mt-6">
          {biblioteca.isFetching && (
            <p className="text-muted flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> procurando na sua biblioteca…
            </p>
          )}
          {biblioteca.error && <p className="text-danger text-sm">{(biblioteca.error as Error).message}</p>}

          {(biblioteca.data?.tracks.length ?? 0) > 0 && (
            <section>
              <h2 className="text-muted text-[11px] font-bold tracking-widest">FAIXAS</h2>
              <div className="mt-2 flex flex-col">
                {biblioteca.data?.tracks.map((track, index) => (
                  <button
                    type="button"
                    key={track.id}
                    onClick={() => play(biblioteca.data.tracks, index, "resultado da busca")}
                    className="hover:bg-surface flex items-center gap-3 rounded-md px-3 py-2.5 text-left"
                  >
                    <Play className="text-muted size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{track.title}</span>
                      <span className="text-muted block truncate text-xs">{track.artist}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(biblioteca.data?.albums.length ?? 0) > 0 && (
            <section className="mt-7">
              <h2 className="text-muted text-[11px] font-bold tracking-widest">ÁLBUNS</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 md:flex md:flex-wrap md:gap-4">
                {biblioteca.data?.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          {query.length > 1 &&
            !biblioteca.isFetching &&
            (biblioteca.data?.tracks.length ?? 0) === 0 &&
            (biblioteca.data?.albums.length ?? 0) === 0 && (
              <p className="text-muted text-sm">
                nada com esse nome na sua biblioteca — tente{" "}
                <button type="button" onClick={() => setAba("musica")} className="text-accent font-semibold">
                  pedir a música
                </button>{" "}
                ou o{" "}
                <button type="button" onClick={() => setAba("catalogo")} className="text-accent font-semibold">
                  álbum inteiro
                </button>
              </p>
            )}
        </div>
      )}

      {aba === "catalogo" && isFetching && <p className="text-muted mt-6 text-sm">buscando no catálogo…</p>}
      {error && <p className="text-danger mt-6 text-sm">{(error as Error).message}</p>}
      {request.error && (
        <p className="text-danger mt-3 text-sm">não deu pra pedir: {(request.error as Error).message}</p>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {aba === "catalogo" && data?.albums.map((album) => {
          const busy = pendingMbid === album.mbid;
          return (
            <div key={album.mbid} className="bg-surface flex items-center gap-3.5 rounded-xl p-3">
              <CoverArt albumMbid={album.mbid} className="size-13 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{album.title}</p>
                <p className="text-muted truncate text-xs">
                  {album.artist}
                  {album.year ? ` · ${album.year}` : ""}
                </p>
              </div>

              {album.state === "absent" && (
                <button
                  type="button"
                  onClick={() => request.mutate(album)}
                  disabled={busy}
                  className="bg-accent text-accent-ink flex w-30 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold disabled:opacity-70"
                >
                  {busy ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> pedindo…
                    </>
                  ) : (
                    <>
                      <Download className="size-3.5" /> Pedir
                    </>
                  )}
                </button>
              )}
              {album.state === "requested" && (
                <span className="text-warn bg-warn/15 flex w-30 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold">
                  <Loader2 className="size-3.5 animate-spin" /> Chegando
                </span>
              )}
              {album.state === "available" && (
                <span className="text-accent bg-accent/15 flex w-30 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold">
                  <Check className="size-3.5" /> Na biblioteca
                </span>
              )}
            </div>
          );
        })}
      </div>
    </main>
  );
}
