import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require";
import { gateway, GatewayError } from "@/lib/gateway/client";

/**
 * Apagar é do gateway porque ele é quem tem a biblioteca montada com escrita —
 * o Navidrome monta somente-leitura de propósito.
 */
export async function POST(request: Request) {
  try {
    await requireSession();
  } catch (response) {
    return response as Response;
  }
  const { path } = (await request.json()) as { path?: string };
  if (!path) return NextResponse.json({ error: "path obrigatorio" }, { status: 400 });

  try {
    const data = await gateway<{ deleted: number }>(`/library?path=${encodeURIComponent(path)}`, {
      method: "DELETE",
    });
    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof GatewayError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
