import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizeAlbum, normalizeTrack } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicAlbum, SubsonicSong } from "@/lib/subsonic/types";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { id } = await context.params;
  const data = await subsonic<{ album?: SubsonicAlbum & { song?: SubsonicSong[] } }>("getAlbum.view", { id });
  if (!data.album) return NextResponse.json({ error: "album nao encontrado" }, { status: 404 });
  return NextResponse.json({
    album: normalizeAlbum(data.album),
    tracks: (data.album.song ?? []).map(normalizeTrack),
  });
}
