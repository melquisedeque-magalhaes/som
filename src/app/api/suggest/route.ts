import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import type { Suggestion } from "@/lib/gateway/types";

/** Sugestão de título vinda do MusicBrainz, via gateway. */
export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const q = new URL(request.url).searchParams.get("q");
  if (!q) return NextResponse.json({ error: "q obrigatorio" }, { status: 400 });

  return NextResponse.json(
    await gateway<{ suggestions: Suggestion[] }>(`/suggest?q=${encodeURIComponent(q)}`)
  );
}
