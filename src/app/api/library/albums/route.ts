import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizeAlbum } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";
import type { SubsonicAlbum } from "@/lib/subsonic/types";

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const sort = new URL(request.url).searchParams.get("sort") ?? "newest";
  const data = await subsonic<{ albumList2?: { album?: SubsonicAlbum[] } }>("getAlbumList2.view", {
    type: sort,
    size: "200",
  });
  return NextResponse.json({ items: (data.albumList2?.album ?? []).map(normalizeAlbum) });
}
