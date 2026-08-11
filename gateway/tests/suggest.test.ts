import { beforeEach, describe, expect, it } from "vitest";
import { clearSuggestCache, parseRecordings, pickCorrection, suggestTracks } from "../src/suggest";

beforeEach(() => clearSuggestCache());

const payload = {
  data: [
    { title: "Forte É o Meu Deus", artist: { name: "Eula Cris" } },
    // A mesma música volta em vários lançamentos (single, playback, ao vivo).
    { title: "Forte É o Meu Deus", artist: { name: "Eula Cris" } },
    { title: "Deus Forte", artist: { name: "Cícera Lopes" } },
    { title: "   ", artist: { name: "Sem Título" } },
  ],
};

describe("parseRecordings", () => {
  it("junta a mesma música repetida em vários lançamentos", () => {
    expect(parseRecordings(payload)).toEqual([
      { title: "Forte É o Meu Deus", artist: "Eula Cris" },
      { title: "Deus Forte", artist: "Cícera Lopes" },
    ]);
  });

  it("descarta gravação sem título", () => {
    expect(parseRecordings(payload).some((s) => s.title.trim() === "")).toBe(false);
  });

  it("aceita faixa sem artista sem quebrar", () => {
    const [sugestao] = parseRecordings({ data: [{ title: "Sem Artista" }] });
    expect(sugestao).toEqual({ title: "Sem Artista", artist: "" });
  });

  it("devolve vazio quando o catálogo não manda faixa", () => {
    expect(parseRecordings({})).toEqual([]);
  });

  it("corta em 8 sugestões", () => {
    const muitas = {
      data: Array.from({ length: 20 }, (_, i) => ({
        title: `Musica ${i}`,
        artist: { name: "Artista" },
      })),
    };
    expect(parseRecordings(muitas)).toHaveLength(8);
  });
});

describe("suggestTracks", () => {
  it("não consulta o catálogo com menos de 3 letras", async () => {
    let chamou = false;
    const resultado = await suggestTracks("fo", {
      fetchJson: async () => {
        chamou = true;
        return payload;
      },
    });
    // O MusicBrainz tolera ~1 consulta por segundo; disparar a cada tecla
    // digitada queimaria o limite antes de o usuário terminar a palavra.
    expect(chamou).toBe(false);
    expect(resultado).toEqual([]);
  });

  it("guarda em cache: a segunda consulta igual não sai da máquina", async () => {
    let chamadas = 0;
    const deps = {
      fetchJson: async () => {
        chamadas += 1;
        return payload;
      },
      now: () => 1000,
    };
    await suggestTracks("forte deus", deps);
    const segunda = await suggestTracks("Forte Deus", deps);

    expect(chamadas).toBe(1);
    expect(segunda[0].title).toBe("Forte É o Meu Deus");
  });

  it("consulta de novo depois do TTL", async () => {
    let chamadas = 0;
    let relogio = 0;
    const deps = {
      fetchJson: async () => {
        chamadas += 1;
        return payload;
      },
      now: () => relogio,
    };
    await suggestTracks("forte deus", deps);
    relogio = 11 * 60 * 1000;
    await suggestTracks("forte deus", deps);

    expect(chamadas).toBe(2);
  });

  it("falha do catálogo não derruba a busca — devolve vazio", async () => {
    const resultado = await suggestTracks("forte deus", {
      fetchJson: async () => {
        throw new Error("503");
      },
    });
    expect(resultado).toEqual([]);
  });
});

describe("pickCorrection", () => {
  const sugestoes = [
    { title: "Ah, Jesus / Coração Igual Ao Teu", artist: "Julliany Souza" },
    { title: "Ah Holy Jesus", artist: "Sufjan Stevens" },
  ];

  it("corrige o nome errado do artista — 'juliane' acha 'Julliany'", () => {
    // Caso real de 10/08/2026: busquei "Juliane" e a artista é Julliany Souza,
    // então o Soulseek (que compara texto literal) nunca acharia a faixa.
    expect(pickCorrection("ha jesus juliane", sugestoes)?.artist).toBe("Julliany Souza");
  });

  it("prefere a sugestão que casa mais palavras do que foi digitado", () => {
    expect(pickCorrection("ah holy jesus", sugestoes)?.artist).toBe("Sufjan Stevens");
  });

  it("com uma palavra digitada exige uma só, mas com duas exige duas", () => {
    // "jesus" sozinho não pode virar título alheio: seria sequestrar a busca.
    expect(pickCorrection("jesus", sugestoes)?.artist).toBe("Julliany Souza");
    expect(pickCorrection("jesus xilofone", sugestoes)).toBe(null);
  });

  it("não corrige quando nada casa", () => {
    expect(pickCorrection("faz chover", sugestoes)).toBe(null);
  });

  it("sem sugestão nenhuma não inventa correção", () => {
    expect(pickCorrection("ha jesus juliane", [])).toBe(null);
  });
});
