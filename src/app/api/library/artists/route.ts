import { NextResponse } from "next/server";
import { subsonic } from "@/lib/subsonic/client";
import { normalizeArtist } from "@/lib/subsonic/normalize";
import { requireSession } from "@/lib/auth/require";

type SubsonicArtists = {
  artists?: { index?: { artist?: { id: string; name: string; albumCount?: number; artistImageUrl?: string }[] }[] };
};

export async function GET() {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const data = await subsonic<SubsonicArtists>("getArtists.view");
  const items = (data.artists?.index ?? []).flatMap((index) => index.artist ?? []).map(normalizeArtist);
  return NextResponse.json({ items });
}
