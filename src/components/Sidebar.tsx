"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AudioLines, Download, House, LibraryBig, ListMusic, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Playlist } from "@/lib/subsonic/types";

// Playlists entra também no celular: sem ela, a tela existia e não havia
// caminho para chegar nela fora do desktop.
const items = [
  { href: "/", label: "Início", icon: House },
  { href: "/buscar", label: "Buscar", icon: Search },
  { href: "/pedidos", label: "Pedidos", icon: Download },
  { href: "/playlists", label: "Playlists", icon: ListMusic },
  { href: "/biblioteca", label: "Você", icon: LibraryBig },
];

const itensDesktop = items;

/** Sidebar no desktop. No celular quem navega é a TabBar. */
export function Sidebar() {
  const pathname = usePathname();
  const playlists = useQuery({
    queryKey: ["playlists"],
    queryFn: () => api<{ items: Playlist[] }>("/api/playlists"),
  });

  return (
    <aside className="bg-surface hidden w-62 shrink-0 flex-col gap-7 px-5 py-6 md:flex">
      <Link href="/" className="flex items-center gap-2.5">
        <AudioLines className="text-accent size-6" />
        <span className="text-[22px] font-bold tracking-tight">Som</span>
      </Link>
      <nav className="flex flex-col gap-1">
        {itensDesktop.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                active ? "bg-elevated font-semibold" : "text-muted font-medium"
              }`}
            >
              <Icon className={`size-[19px] ${active ? "text-accent" : "text-muted"}`} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-line min-h-0 flex-1 border-t pt-5">
        <div className="flex items-center justify-between">
          <span className="text-muted text-[11px] font-bold tracking-widest">PLAYLISTS</span>
          <Link href="/playlists" aria-label="Nova playlist">
            <Plus className="text-muted size-4" />
          </Link>
        </div>
        <div className="mt-2 flex flex-col gap-0.5 overflow-y-auto">
          {(playlists.data?.items ?? []).map((playlist) => (
            <Link
              key={playlist.id}
              href={`/playlists/${playlist.id}`}
              className="text-muted hover:text-fg truncate rounded-lg px-3 py-2 text-[13px] font-medium"
            >
              {playlist.name}
            </Link>
          ))}
          {(playlists.data?.items ?? []).length === 0 && (
            <span className="text-muted px-3 py-2 text-[11px]">nenhuma ainda</span>
          )}
        </div>
      </div>
    </aside>
  );
}

/** Navegação do celular, conforme o desenho: 4 abas fixas embaixo. */
export function TabBar() {
  const pathname = usePathname();

  return (
    <nav className="bg-surface border-line fixed inset-x-0 bottom-0 z-40 flex border-t px-2 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} className="flex flex-1 flex-col items-center gap-1.5 py-1.5">
            <Icon className={`size-[21px] ${active ? "text-accent" : "text-muted"}`} />
            <span className={`text-[10.5px] ${active ? "text-accent font-bold" : "text-muted font-medium"}`}>
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
