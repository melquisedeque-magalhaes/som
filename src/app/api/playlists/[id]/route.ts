import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizePlaylist, normalizeTrack } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicPlaylist, SubsonicSong } from "@/lib/subsonic/types";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { id } = await context.params;
  const data = await subsonic<{ playlist?: SubsonicPlaylist & { entry?: SubsonicSong[] } }>("getPlaylist.view", { id });
  if (!data.playlist) return NextResponse.json({ error: "playlist nao encontrada" }, { status: 404 });
  return NextResponse.json({
    playlist: normalizePlaylist(data.playlist),
    tracks: (data.playlist.entry ?? []).map(normalizeTrack),
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { id } = await context.params;
  const body = (await request.json()) as {
    addTrackId?: string;
    addTrackIds?: string[];
    removeIndex?: number;
    name?: string;
  };

  const params: Record<string, string | string[]> = { playlistId: id };
  const paraAdicionar = body.addTrackIds ?? (body.addTrackId ? [body.addTrackId] : []);
  if (paraAdicionar.length > 0) params.songIdToAdd = paraAdicionar;
  if (typeof body.removeIndex === "number") params.songIndexToRemove = String(body.removeIndex);
  if (body.name?.trim()) params.name = body.name.trim();
  if (Object.keys(params).length === 1) {
    return NextResponse.json({ error: "nada para alterar" }, { status: 400 });
  }

  await subsonic("updatePlaylist.view", params);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { id } = await context.params;
  await subsonic("deletePlaylist.view", { id });
  return NextResponse.json({ ok: true });
}
