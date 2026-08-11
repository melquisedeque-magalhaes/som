import { subsonicAuth } from "./normalize";

const CLIENT = "som";
const API_VERSION = "1.16.1";

type Envelope<T> = { "subsonic-response": { status: string; error?: { message: string } } & T };

function baseUrl(): string {
  const url = process.env.NAVIDROME_URL;
  if (!url) throw new Error("NAVIDROME_URL obrigatorio");
  return url.replace(/\/$/, "");
}

/**
 * Chama o Navidrome com o usuário de serviço e devolve o conteúdo do envelope.
 * O Subsonic responde 200 mesmo em erro, então quem valida é o `status`.
 */
export async function subsonic<T>(
  endpoint: string,
  params: Record<string, string | string[]> = {}
): Promise<T> {
  const user = process.env.NAVIDROME_SERVICE_USER;
  const password = process.env.NAVIDROME_SERVICE_PASSWORD;
  if (!user || !password) throw new Error("credenciais de servico do Navidrome obrigatorias");

  // Parâmetro repetido é obrigatório aqui: `updatePlaylist` aceita vários
  // songIdToAdd numa chamada, e mandar uma chamada por faixa faz o Navidrome
  // perder faixas — uma atualização sobrescreve a anterior.
  const query = new URLSearchParams();
  for (const [chave, valor] of Object.entries(params)) {
    for (const item of Array.isArray(valor) ? valor : [valor]) query.append(chave, item);
  }
  for (const [chave, valor] of Object.entries({
    ...subsonicAuth(user, password),
    v: API_VERSION,
    c: CLIENT,
    f: "json",
  })) {
    query.append(chave, valor);
  }
  const res = await fetch(`${baseUrl()}/rest/${endpoint}?${query}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`navidrome ${endpoint} respondeu ${res.status}`);

  const body = (await res.json()) as Envelope<T>;
  const envelope = body["subsonic-response"];
  if (envelope.status !== "ok") throw new Error(envelope.error?.message ?? "erro do navidrome");
  return envelope as unknown as T;
}

/** Valida credenciais de um usuário qualquer — é o login do app. */
export async function pingAs(user: string, password: string): Promise<boolean> {
  const query = new URLSearchParams({
    ...subsonicAuth(user, password),
    v: API_VERSION,
    c: CLIENT,
    f: "json",
  });
  const res = await fetch(`${baseUrl()}/rest/ping.view?${query}`, { cache: "no-store" });
  if (!res.ok) return false;
  const body = (await res.json()) as Envelope<unknown>;
  return body["subsonic-response"].status === "ok";
}
