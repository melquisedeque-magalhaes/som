"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { Suggestion } from "@/lib/gateway/types";

const DEBOUNCE_MS = 400;

/**
 * Sugere títulos de música enquanto o usuário digita.
 *
 * Existe por causa de um limite do Soulseek: ele casa nome de ARQUIVO, então
 * quem erra uma palavra do título não acha nada. A sugestão vem do Deezer, que
 * tolera erro de digitação — o MusicBrainz não corrige nome de artista — e
 * serve para escolher o nome que existe de verdade em vez de adivinhar.
 */
export function SearchSuggestions({
  term,
  visivel,
  onPick,
}: {
  term: string;
  /** Some depois que a busca já saiu: aí ela cumpriu o papel e só ocupa tela. */
  visivel: boolean;
  onPick: (titulo: string) => void;
}) {
  // Sem espera, cada tecla vira uma consulta ao catálogo externo.
  const [atrasado, setAtrasado] = useState(term);
  useEffect(() => {
    const timer = setTimeout(() => setAtrasado(term), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const { data } = useQuery({
    queryKey: ["suggest", atrasado],
    queryFn: () => api<{ suggestions: Suggestion[] }>(`/api/suggest?q=${encodeURIComponent(atrasado)}`),
    enabled: atrasado.trim().length > 2,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

  // Cinco basta: com oito, um título clássico gigante quebrava em quatro
  // linhas cada e empurrava o resultado da busca para fora da tela no celular.
  const sugestoes = (data?.suggestions ?? []).slice(0, 5);
  if (!visivel || sugestoes.length === 0) return null;

  return (
    <div className="mt-3">
      <p className="text-muted flex items-center gap-1.5 text-[11px] font-bold tracking-widest">
        <Sparkles className="size-3" /> É ISSO?
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {sugestoes.map((sugestao) => (
          <button
            key={`${sugestao.title}-${sugestao.artist}`}
            type="button"
            onClick={() => onPick(sugestao.title)}
            className="bg-surface border-line hover:border-accent flex max-w-full items-baseline gap-1.5 overflow-hidden rounded-full border px-3.5 py-2 text-left text-[13px] whitespace-nowrap"
          >
            <span className="max-w-52 truncate font-semibold">{sugestao.title}</span>
            {sugestao.artist && <span className="text-muted max-w-32 truncate">· {sugestao.artist}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
