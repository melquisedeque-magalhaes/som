import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import type { TrackDownload } from "@/lib/gateway/types";

export async function GET() {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  return NextResponse.json(await gateway<{ downloads: TrackDownload[] }>("/tracks/downloads"));
}

/** Traz para a biblioteca o que já terminou de baixar. Idempotente. */
export async function POST() {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const data = await gateway<{ moved: number; skipped: number; titles: string[] }>("/tracks/import", {
    method: "POST",
  });
  return NextResponse.json(data);
}
