import { describe, expect, it } from "vitest";
import { duracao, qualidade } from "@/lib/tracks/format";

describe("duracao", () => {
  it("formata segundos em minuto e segundo com dois dígitos", () => {
    expect(duracao(251)).toBe("4:11");
    expect(duracao(65)).toBe("1:05");
  });

  it("devolve vazio quando o Soulseek não informa duração", () => {
    expect(duracao(null)).toBe("");
    expect(duracao(0)).toBe("");
  });
});

describe("qualidade", () => {
  it("mostra formato e bitrate quando os dois existem", () => {
    expect(qualidade({ format: ".mp3", bitrate: 320 })).toBe("MP3 320");
  });

  it("mostra só o formato quando não há bitrate — FLAC nunca reporta", () => {
    expect(qualidade({ format: ".flac", bitrate: null })).toBe("FLAC");
  });
});
