import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import type { TrackSearchView } from "@/lib/gateway/types";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { id } = await params;
  return NextResponse.json(await gateway<TrackSearchView>(`/tracks/search/${encodeURIComponent(id)}`));
}
