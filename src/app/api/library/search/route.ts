import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizeAlbum, normalizeArtist, normalizeTrack } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicAlbum, SubsonicSong } from "@/lib/subsonic/types";

type Search3 = {
  searchResult3?: {
    song?: SubsonicSong[];
    album?: SubsonicAlbum[];
    artist?: { id: string; name: string; albumCount?: number; artistImageUrl?: string }[];
  };
};

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const q = new URL(request.url).searchParams.get("q");
  if (!q) return NextResponse.json({ error: "q obrigatorio" }, { status: 400 });

  const data = await subsonic<Search3>("search3.view", {
    query: q,
    songCount: "50",
    albumCount: "20",
    artistCount: "20",
  });
  return NextResponse.json({
    tracks: (data.searchResult3?.song ?? []).map(normalizeTrack),
    albums: (data.searchResult3?.album ?? []).map(normalizeAlbum),
    artists: (data.searchResult3?.artist ?? []).map(normalizeArtist),
  });
}
