"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import type { Album } from "@/lib/subsonic/types";

export function AlbumCard({ album }: { album: Album }) {
  return (
    <Link href={`/album/${album.id}`} className="bg-surface group flex w-full flex-col rounded-xl p-3 md:w-52">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada com salt novo a cada render; o otimizador do Next cachearia uma assinatura morta */}
        <img
          src={album.coverUrl}
          alt={album.title}
          loading="lazy"
          className="bg-elevated aspect-square w-full rounded-lg object-cover"
        />
        <span className="bg-accent absolute right-2.5 bottom-2.5 grid size-9 place-items-center rounded-full opacity-0 transition group-hover:opacity-100">
          <Play className="text-accent-ink size-4" />
        </span>
      </div>
      {/* Duas linhas fixas para o título: com altura variável, um álbum de nome
          longo desalinhava a fileira inteira da grade. */}
      <p className="mt-3 line-clamp-2 min-h-9.5 text-[13px] font-semibold">{album.title}</p>
      <p className="text-muted mt-auto truncate pt-1 text-xs">
        {album.artist}
        {album.year ? ` · ${album.year}` : ""}
      </p>
    </Link>
  );
}
