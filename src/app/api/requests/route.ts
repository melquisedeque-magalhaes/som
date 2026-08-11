import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";
import type { MusicRequest } from "@/lib/gateway/types";

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  // A Home quer só o que está em andamento; a tela de Pedidos quer tudo.
  const todos = new URL(request.url).searchParams.get("all") === "1";
  const data = await gateway<{ requests: MusicRequest[] }>("/requests");
  return NextResponse.json({
    requests: todos ? data.requests : data.requests.filter((item) => item.status !== "done"),
  });
}

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const body = (await request.json()) as { albumMbid?: string; artistMbid?: string | null; title?: string };
  if (!body.albumMbid) return NextResponse.json({ error: "albumMbid obrigatorio" }, { status: 400 });

  const created = await gateway<{ id: string }>("/requests", { method: "POST", body: JSON.stringify(body) });
  return NextResponse.json(created, { status: 201 });
}
