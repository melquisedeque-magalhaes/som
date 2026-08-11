"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Album, Artist, Track } from "@/lib/subsonic/types";

export type Favoritos = { tracks: Track[]; albums: Album[]; artists: Artist[] };
export type TipoFavorito = "track" | "album" | "artist";

/**
 * Favoritos vivem no Navidrome (star/unstar do Subsonic). A lista inteira é
 * pequena e serve de fonte de verdade para saber se um item está marcado —
 * mais simples e mais honesto que espalhar um `starred` por cada resposta.
 */
export function useFavorites() {
  const queryClient = useQueryClient();

  const consulta = useQuery({
    queryKey: ["favorites"],
    queryFn: () => api<Favoritos>("/api/favorites"),
    staleTime: 60_000,
  });

  const alternar = useMutation({
    mutationFn: async (alvo: { type: TipoFavorito; id: string; marcado: boolean }) => {
      await api("/api/favorites", {
        method: alvo.marcado ? "DELETE" : "POST",
        body: JSON.stringify({ type: alvo.type, id: alvo.id }),
      });
      return alvo;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });

  const ids = {
    track: new Set((consulta.data?.tracks ?? []).map((item) => item.id)),
    album: new Set((consulta.data?.albums ?? []).map((item) => item.id)),
    artist: new Set((consulta.data?.artists ?? []).map((item) => item.id)),
  };

  return {
    favoritos: consulta.data,
    carregando: consulta.isLoading,
    ehFavorito: (type: TipoFavorito, id: string) => ids[type].has(id),
    alternar: (type: TipoFavorito, id: string) =>
      alternar.mutate({ type, id, marcado: ids[type].has(id) }),
    alternando: alternar.isPending ? alternar.variables?.id : null,
  };
}
