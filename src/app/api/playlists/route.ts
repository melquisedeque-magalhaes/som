import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizePlaylist } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicPlaylist } from "@/lib/subsonic/types";

export async function GET() {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const data = await subsonic<{ playlists?: { playlist?: SubsonicPlaylist[] } }>("getPlaylists.view");
  return NextResponse.json({ items: (data.playlists?.playlist ?? []).map(normalizePlaylist) });
}

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { name, trackIds } = (await request.json()) as { name?: string; trackIds?: string[] };
  if (!name?.trim()) return NextResponse.json({ error: "nome obrigatorio" }, { status: 400 });

  const params: Record<string, string | string[]> = { name: name.trim() };
  if (trackIds?.length) params.songId = trackIds;

  const created = await subsonic<{ playlist?: SubsonicPlaylist }>("createPlaylist.view", params);
  return NextResponse.json(
    { playlist: created.playlist ? normalizePlaylist(created.playlist) : null },
    { status: 201 }
  );
}
