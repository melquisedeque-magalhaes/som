import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const body = (await request.json()) as { albumId?: number; guid?: string };
  if (!body.albumId || !body.guid) {
    return NextResponse.json({ error: "albumId e guid obrigatorios" }, { status: 400 });
  }
  const data = await gateway<{ grabbed: string }>("/releases/grab", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return NextResponse.json(data);
}
