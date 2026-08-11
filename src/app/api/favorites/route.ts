import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizeAlbum, normalizeArtist, normalizeTrack } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicAlbum, SubsonicSong } from "@/lib/subsonic/types";

type Starred = {
  starred2?: {
    song?: SubsonicSong[];
    album?: SubsonicAlbum[];
    artist?: { id: string; name: string; albumCount?: number; artistImageUrl?: string }[];
  };
};

/** O Subsonic usa um parâmetro diferente por tipo de coisa favoritada. */
const PARAMETRO = { track: "id", album: "albumId", artist: "artistId" } as const;
type Tipo = keyof typeof PARAMETRO;

function lerCorpo(body: unknown): { tipo: Tipo; id: string } | null {
  const { type, id } = (body ?? {}) as { type?: string; id?: string };
  if (!id || !type || !(type in PARAMETRO)) return null;
  return { tipo: type as Tipo, id };
}

export async function GET() {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const data = await subsonic<Starred>("getStarred2.view");
  return NextResponse.json({
    tracks: (data.starred2?.song ?? []).map(normalizeTrack),
    albums: (data.starred2?.album ?? []).map(normalizeAlbum),
    artists: (data.starred2?.artist ?? []).map(normalizeArtist),
  });
}

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const alvo = lerCorpo(await request.json());
  if (!alvo) return NextResponse.json({ error: "type e id obrigatorios" }, { status: 400 });

  await subsonic("star.view", { [PARAMETRO[alvo.tipo]]: alvo.id });
  return NextResponse.json({ starred: true });
}

export async function DELETE(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const alvo = lerCorpo(await request.json());
  if (!alvo) return NextResponse.json({ error: "type e id obrigatorios" }, { status: 400 });

  await subsonic("unstar.view", { [PARAMETRO[alvo.tipo]]: alvo.id });
  return NextResponse.json({ starred: false });
}
