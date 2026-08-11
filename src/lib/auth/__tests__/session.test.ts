import { beforeEach, describe, expect, it } from "vitest";
import { createSession, readSession } from "../session";

beforeEach(() => {
  process.env.SESSION_SECRET = "0123456789abcdef0123456789abcdef";
});

describe("session", () => {
  it("ida e volta preserva o usuário", async () => {
    const token = await createSession("melqui");
    expect(await readSession(token)).toEqual({ user: "melqui" });
  });

  it("token ausente devolve null", async () => {
    expect(await readSession(undefined)).toBe(null);
  });

  it("token corrompido devolve null em vez de lançar", async () => {
    const token = await createSession("melqui");
    expect(await readSession(`${token.slice(0, -3)}aaa`)).toBe(null);
  });

  it("token assinado com outro segredo devolve null", async () => {
    const token = await createSession("melqui");
    process.env.SESSION_SECRET = "ffffffffffffffffffffffffffffffff";
    expect(await readSession(token)).toBe(null);
  });

  it("sem SESSION_SECRET a criação falha explicitamente", async () => {
    delete process.env.SESSION_SECRET;
    await expect(createSession("melqui")).rejects.toThrow(/SESSION_SECRET/);
  });

  it("string vazia não é sessão válida", async () => {
    expect(await readSession("")).toBe(null);
  });

  it("usuários diferentes não colidem", async () => {
    const a = await createSession("melqui");
    const b = await createSession("kassia");
    expect(await readSession(a)).toEqual({ user: "melqui" });
    expect(await readSession(b)).toEqual({ user: "kassia" });
  });
});
