import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway } from "@/lib/gateway/client";

/**
 * Abre a busca de FAIXA no Soulseek e devolve o id para a tela acompanhar.
 *
 * Não devolve resultado: a busca leva ~30s e o gateway só tem as respostas
 * quando ela fecha. Quem espera é a tela, mostrando o contador subir.
 */
export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const body = (await request.json()) as { q?: string };
  if (!body.q) return NextResponse.json({ error: "q obrigatorio" }, { status: 400 });

  const data = await gateway<{ searchId: string }>("/tracks/search", {
    method: "POST",
    body: JSON.stringify({ q: body.q }),
  });
  return NextResponse.json(data);
}
