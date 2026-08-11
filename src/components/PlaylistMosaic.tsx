"use client";

import { useState } from "react";
import { ListMusic } from "lucide-react";

/**
 * Mosaico de até 4 capas, como no desenho. Cada imagem cai para o fundo se o
 * Navidrome não servir a capa daquela faixa — playlist com capa faltando não
 * pode virar buraco branco.
 */
export function PlaylistMosaic({ coverUrls, className = "" }: { coverUrls: string[]; className?: string }) {
  const [quebradas, setQuebradas] = useState<Record<number, boolean>>({});
  const capas = coverUrls.slice(0, 4);

  // Mosaico só com as quatro capas de verdade. Com menos, mostra uma capa
  // inteira: repetir a mesma imagem nos quatro quadrantes (o que a listagem
  // fazia, porque `getPlaylists` só devolve uma capa) parecia defeito de
  // renderização, e deixar quadrante vazio abre buraco no card.
  if (capas.length < 4 && !quebradas[0]) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- URL assinada por render
      <img
        src={capas[0]}
        alt=""
        loading="lazy"
        onError={() => setQuebradas({ 0: true })}
        className={`bg-elevated object-cover ${className}`}
      />
    );
  }

  if (capas.length === 0) {
    return (
      <div className={`bg-elevated grid place-items-center ${className}`}>
        <ListMusic className="text-muted size-1/3" />
      </div>
    );
  }

  return (
    <div className={`bg-elevated grid grid-cols-2 overflow-hidden ${className}`}>
      {[0, 1, 2, 3].map((slot) => {
        // Sem `%`: quadrante sem capa fica vazio em vez de repetir a anterior.
        const url = capas[slot];
        if (!url || quebradas[slot]) return <div key={slot} className="bg-elevated size-full" />;
        return (
          // eslint-disable-next-line @next/next/no-img-element -- URL assinada por render
          <img
            key={slot}
            src={url}
            alt=""
            loading="lazy"
            onError={() => setQuebradas((atual) => ({ ...atual, [slot]: true }))}
            className="size-full object-cover"
          />
        );
      })}
    </div>
  );
}
