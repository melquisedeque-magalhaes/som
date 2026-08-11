const TIMEOUT_MS = 25_000;

/**
 * Fala com o som-gateway no CT105. A API key do Lidarr nunca chega aqui.
 *
 * O caminho passa pelo túnel Cloudflare de casa, que responde em ~2s e às
 * vezes tem pico — o timeout padrão de 10s do Node derrubava a requisição
 * antes de o túnel acordar. Daí o timeout maior e uma segunda tentativa.
 */
export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export async function gateway<T>(path: string, init?: RequestInit): Promise<T> {
  const base = process.env.SOM_GATEWAY_URL;
  const token = process.env.SOM_GATEWAY_TOKEN;
  if (!base || !token) throw new Error("configuracao do gateway incompleta");

  const url = `${base.replace(/\/$/, "")}${path}`;
  // Content-Type json sem corpo faz o Fastify tentar parsear nada e responder
  // 400 "Bad Request" — foi o que quebrou o DELETE.
  const options: RequestInit = {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        // Erro do gateway é resposta legítima, não falha de rede: propaga o
        // status e a mensagem para o usuário ver o motivo real em vez de 500.
        const corpo = (await res.json().catch(() => ({}))) as { error?: string };
        throw new GatewayError(corpo.error ?? `gateway ${path} respondeu ${res.status}`, res.status);
      }
      return (await res.json()) as T;
    } catch (error) {
      lastError = error;
      // 4xx é decisão do gateway: repetir não muda nada.
      if (error instanceof GatewayError && error.status < 500) throw error;
      // Um POST que já chegou no Lidarr não pode ser repetido: repetir criaria
      // o álbum duas vezes. Só GET é seguro para nova tentativa.
      if ((init?.method ?? "GET") !== "GET") break;
    }
  }
  throw new Error(
    `nao consegui falar com o gateway (${path}): ${lastError instanceof Error ? lastError.message : "erro desconhecido"}`
  );
}
