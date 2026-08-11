"use client";

import { useState } from "react";
import { Music } from "lucide-react";
import { coverArtUrl } from "@/lib/covers";

/**
 * Capa por MBID, para álbum que ainda não está na biblioteca.
 *
 * O Cover Art Archive devolve 404 para boa parte do catálogo nacional, então
 * o fallback não é opcional — sem ele a tela mostraria imagem quebrada.
 */
export function CoverArt({
  albumMbid,
  className = "",
  size = 250,
}: {
  albumMbid: string;
  className?: string;
  size?: 250 | 500;
}) {
  const [failed, setFailed] = useState(false);
  const url = coverArtUrl(albumMbid, size);

  if (!url || failed) {
    return (
      <div className={`bg-elevated grid place-items-center ${className}`}>
        <Music className="text-muted size-1/3" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- host externo, sem otimizador
    <img
      src={url}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
