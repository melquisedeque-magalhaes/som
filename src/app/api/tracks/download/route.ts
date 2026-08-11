import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";

export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const body = (await request.json()) as { id?: string; searchId?: string };
  // O searchId acompanha o pedido porque o tamanho exato do arquivo vem da
  // resposta da busca: com tamanho arredondado o Soulseek aborta em 0%.
  if (!body.id || !body.searchId) {
    return NextResponse.json({ error: "id e searchId obrigatorios" }, { status: 400 });
  }
  const data = await gateway<{ queued: string }>("/tracks/download", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return NextResponse.json(data);
}
