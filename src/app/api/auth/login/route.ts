import { NextResponse } from "next/server";
import { pingAs } from "@/lib/subsonic/client";
import { createSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/session";
import { penalizeFailedLogin } from "@/lib/auth/throttle";

export async function POST(request: Request) {
  const { user, password } = (await request.json()) as { user?: string; password?: string };
  if (!user || !password) {
    await penalizeFailedLogin();
    return NextResponse.json({ error: "credenciais invalidas" }, { status: 401 });
  }
  if (!(await pingAs(user, password))) {
    await penalizeFailedLogin();
    return NextResponse.json({ error: "credenciais invalidas" }, { status: 401 });
  }
  const response = NextResponse.json({ user });
  response.cookies.set(SESSION_COOKIE, await createSession(user), sessionCookieOptions);
  return response;
}
