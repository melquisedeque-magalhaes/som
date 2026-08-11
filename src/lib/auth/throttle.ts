const FAILURE_DELAY_MS = 1500;

/**
 * Atraso fixo em toda tentativa de login que falha.
 *
 * A app roda em serverless, então não há memória compartilhada entre
 * invocações para contar tentativas por IP — um contador em memória seria
 * teatro. O que funciona sem estado é encarecer cada tentativa: 1,5s derruba
 * o teto de milhares de tentativas por minuto para dezenas.
 *
 * Isso NÃO substitui uma camada de borda (Cloudflare Access ou rate limit no
 * proxy) — é o que dá para fazer dentro do app.
 *
 * O atraso é o mesmo para senha errada e usuário inexistente, de propósito:
 * tempos diferentes revelam quais contas existem.
 */
export async function penalizeFailedLogin(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS));
}
