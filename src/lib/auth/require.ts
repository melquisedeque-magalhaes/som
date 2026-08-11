import { cookies } from "next/headers";
import { readSession, SESSION_COOKIE } from "./session";

/**
 * Vive separado de `session.ts` porque importa `next/headers`, que só existe
 * em request scope — os testes de sessão rodam sem isso.
 */
export async function requireSession(): Promise<{ user: string }> {
  const jar = await cookies();
  const session = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (!session) {
    throw new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  return session;
}
