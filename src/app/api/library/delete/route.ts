import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway, GatewayError } from "@/lib/gateway/client";

/**
 * Apagar é do gateway porque ele é quem tem a biblioteca montada com escrita —
 * o Navidrome monta somente-leitura de propósito.
 *
 * Aceita uma LISTA de caminhos: apagar álbum pela pasta não funciona, porque o
 * caminho que o Navidrome reporta é virtual (montado das tags) e a pasta real
 * pode ter outro nome. Quem apaga álbum manda as faixas.
 */
export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const body = (await request.json()) as { path?: string; paths?: string[] };
  const caminhos = (body.paths ?? (body.path ? [body.path] : [])).filter(
    (cada) => typeof cada === "string" && cada.length > 0
  );
  if (caminhos.length === 0) return NextResponse.json({ error: "path obrigatorio" }, { status: 400 });

  const query = caminhos.map((cada) => `path=${encodeURIComponent(cada)}`).join("&");
  try {
    const data = await gateway<{ deleted: number; requested: number }>(`/library?${query}`, {
      method: "DELETE",
    });
    // `deleted: 0` é falha, não sucesso silencioso: era isso que fazia o álbum
    // desaparecer da tela e continuar no servidor.
    if (data.deleted === 0) {
      return NextResponse.json(
        { error: "nada foi apagado — o arquivo não está onde a biblioteca diz que está" },
        { status: 422 }
      );
    }
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof GatewayError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
