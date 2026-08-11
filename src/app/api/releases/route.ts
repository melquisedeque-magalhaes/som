import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import type { ReleaseOption } from "@/lib/gateway/types";

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const albumId = new URL(request.url).searchParams.get("albumId");
  if (!albumId) return NextResponse.json({ error: "albumId obrigatorio" }, { status: 400 });

  const data = await gateway<{ releases: ReleaseOption[] }>(`/releases?albumId=${encodeURIComponent(albumId)}`);
  return NextResponse.json(data);
}
