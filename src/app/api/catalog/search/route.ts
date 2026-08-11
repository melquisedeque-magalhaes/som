import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import { resolveCatalogState, type CatalogAlbum } from "@/lib/catalog/state";
import type { MusicRequest } from "@/lib/gateway/types";

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const q = new URL(request.url).searchParams.get("q");
  if (!q) return NextResponse.json({ error: "q obrigatorio" }, { status: 400 });

  const [catalog, requests] = await Promise.all([
    gateway<{ albums: Omit<CatalogAlbum, "state">[] }>(`/catalog?q=${encodeURIComponent(q)}`),
    gateway<{ requests: MusicRequest[] }>("/requests"),
  ]);

  const libraryMbids = new Set(requests.requests.filter((r) => r.status === "done").map((r) => r.albumMbid));
  const requestedMbids = new Set(requests.requests.filter((r) => r.status !== "done").map((r) => r.albumMbid));

  const albums: CatalogAlbum[] = catalog.albums.map((album) => ({
    ...album,
    state: resolveCatalogState({ mbid: album.mbid, libraryMbids, requestedMbids }),
  }));
  return NextResponse.json({ albums });
}
