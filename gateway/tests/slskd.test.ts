import { describe, expect, it } from "vitest";
import {
  candidatesFrom,
  decodeCandidateId,
  encodeCandidateId,
  extensionOf,
  findFile,
  buildSearchTerm,
  isSearchDone,
  shorterTerm,
  retryTerm,
  buildVariants,
  withinEditDistance,
  editBudget,
  titleRelevance,
  rankCandidates,
  readTrackSearch,
  titleOf,
  type SearchProgress,
  type SlskdClient,
  type SlskdResponse,
} from "../src/slskd";

const REMOTO = "Shared\\Music\\Aline Barros\\20 Anos Ao Vivo\\05 - O Poder do Teu Amor.flac";

function resposta(over: Partial<SlskdResponse> = {}): SlskdResponse {
  return {
    username: "vizinho",
    hasFreeUploadSlot: true,
    queueLength: 0,
    files: [{ filename: REMOTO, size: 4_296_884, bitRate: null, length: 251 }],
    ...over,
  };
}

describe("titleOf", () => {
  it("tira número de faixa e extensão do caminho do Windows", () => {
    expect(titleOf(REMOTO)).toBe("O Poder do Teu Amor");
  });

  it("mantém número que faz parte do nome da música", () => {
    expect(titleOf("pasta/7 Vidas.mp3")).toBe("7 Vidas");
  });

  it("aceita caminho sem pasta nenhuma", () => {
    expect(titleOf("Ha Jesus.mp3")).toBe("Ha Jesus");
  });
});

describe("extensionOf", () => {
  it("normaliza a extensão em minúscula", () => {
    expect(extensionOf("a\\B.FLAC")).toBe(".flac");
  });

  it("devolve vazio quando não há extensão", () => {
    expect(extensionOf("a\\folder")).toBe("");
  });
});

describe("encodeCandidateId", () => {
  it("sobrevive à ida e volta com barra invertida e acento", () => {
    const id = encodeCandidateId("vizinho", REMOTO);
    expect(id).not.toContain("\\");
    expect(decodeCandidateId(id)).toEqual({ username: "vizinho", filename: REMOTO });
  });

  it("recusa id sem separador entre usuário e arquivo", () => {
    expect(decodeCandidateId(Buffer.from("soUsuario", "utf8").toString("base64url"))).toBe(null);
  });

  it("recusa id sem nome de arquivo depois do separador", () => {
    expect(decodeCandidateId(Buffer.from("vizinho ", "utf8").toString("base64url"))).toBe(null);
  });
});

describe("candidatesFrom", () => {
  it("descreve a faixa com tamanho em MB e pasta de origem", () => {
    const [candidato] = candidatesFrom([resposta()]);
    expect(candidato.title).toBe("O Poder do Teu Amor");
    expect(candidato.folder).toBe("20 Anos Ao Vivo");
    expect(candidato.format).toBe(".flac");
    expect(candidato.sizeMb).toBe(4.1);
    expect(candidato.seconds).toBe(251);
    expect(candidato.freeSlot).toBe(true);
  });

  it("ignora capa e log que vêm junto na mesma resposta", () => {
    const candidatos = candidatesFrom([
      resposta({
        files: [
          { filename: "pasta\\folder.jpg", size: 90_000 },
          { filename: "pasta\\log.txt", size: 900 },
          { filename: "pasta\\01 - Faixa.mp3", size: 1_048_576, bitRate: 320 },
        ],
      }),
    ]);
    expect(candidatos).toHaveLength(1);
    expect(candidatos[0].title).toBe("Faixa");
    expect(candidatos[0].bitrate).toBe(320);
  });

  it("marca slot ocupado e fila de quem não tem vaga", () => {
    const [candidato] = candidatesFrom([resposta({ hasFreeUploadSlot: false, queueLength: 42 })]);
    expect(candidato.freeSlot).toBe(false);
    expect(candidato.queueLength).toBe(42);
  });
});

const comFila = candidatesFrom([
  resposta({
    username: "lento",
    hasFreeUploadSlot: false,
    queueLength: 30,
    files: [{ filename: "p\\01 - Musica.flac", size: 30_000_000 }],
  }),
]);
const livre = candidatesFrom([
  resposta({
    username: "rapido",
    hasFreeUploadSlot: true,
    queueLength: 0,
    files: [{ filename: "p\\01 - Musica.mp3", size: 8_000_000, bitRate: 320 }],
  }),
]);

describe("rankCandidates", () => {
  it("põe slot livre na frente mesmo com formato pior", () => {
    const ordenado = rankCandidates([...comFila, ...livre], 10);
    expect(ordenado.map((c) => c.username)).toEqual(["rapido", "lento"]);
  });

  it("desempata pela fila menor quando os dois têm slot livre", () => {
    const cheio = candidatesFrom([
      resposta({ username: "cheio", queueLength: 9, files: [{ filename: "p\\A.mp3", size: 1, bitRate: 320 }] }),
    ]);
    const vazio = candidatesFrom([
      resposta({ username: "vazio", queueLength: 1, files: [{ filename: "p\\B.mp3", size: 1, bitRate: 320 }] }),
    ]);
    expect(rankCandidates([...cheio, ...vazio], 10).map((c) => c.username)).toEqual(["vazio", "cheio"]);
  });

  it("prefere FLAC a MP3 320 quando fila e slot são iguais", () => {
    const mp3 = candidatesFrom([
      resposta({ username: "mp3", files: [{ filename: "p\\A.mp3", size: 1, bitRate: 320 }] }),
    ]);
    const flac = candidatesFrom([
      resposta({ username: "flac", files: [{ filename: "p\\A.flac", size: 1, bitRate: null }] }),
    ]);
    expect(rankCandidates([...mp3, ...flac], 10).map((c) => c.username)).toEqual(["flac", "mp3"]);
  });

  it("mostra a mesma faixa uma vez só, guardando a melhor fonte", () => {
    const ruim = candidatesFrom([
      resposta({ username: "ruim", queueLength: 20, files: [{ filename: "p\\01 - Igual.mp3", size: 1, bitRate: 128 }] }),
    ]);
    const bom = candidatesFrom([
      resposta({ username: "bom", queueLength: 0, files: [{ filename: "outra\\01 - Igual.mp3", size: 1, bitRate: 320 }] }),
    ]);
    const ordenado = rankCandidates([...ruim, ...bom], 10);
    expect(ordenado).toHaveLength(1);
    expect(ordenado[0].username).toBe("bom");
  });

  it("respeita o limite pedido", () => {
    const muitos = candidatesFrom([
      resposta({
        files: [
          { filename: "p\\1 - A.mp3", size: 1 },
          { filename: "p\\2 - B.mp3", size: 1 },
          { filename: "p\\3 - C.mp3", size: 1 },
        ],
      }),
    ]);
    expect(rankCandidates(muitos, 2)).toHaveLength(2);
  });
});

describe("isSearchDone", () => {
  it("aceita as duas formas de encerramento do Soulseek", () => {
    expect(isSearchDone("Completed, ResponseLimitReached")).toBe(true);
    expect(isSearchDone("Completed, TimedOut")).toBe(true);
  });

  it("não considera busca em andamento como encerrada", () => {
    expect(isSearchDone("InProgress")).toBe(false);
  });
});

function clienteFalso(progress: SearchProgress, responses: SlskdResponse[]) {
  const chamadas = { responses: 0 };
  const client: SlskdClient = {
    startSearch: async () => "busca-1",
    search: async () => progress,
    responses: async () => {
      chamadas.responses += 1;
      return responses;
    },
    enqueue: async () => undefined,
    downloads: async () => [],
  };
  return { client, chamadas };
}

describe("buildSearchTerm", () => {
  it("tira palavra de ruído porque cada palavra é um filtro AND no Soulseek", () => {
    // Caso real de 10/08/2026: este termo devolveu ZERO arquivos.
    expect(buildSearchTerm("Forte e meu Deus eula")).toBe("forte deus eula");
  });

  it("tira 'ao vivo', que quase nunca está no nome do arquivo", () => {
    expect(buildSearchTerm("Faz Chover Ao Vivo")).toBe("faz chover");
  });

  it("PRESERVA o acento — o Soulseek é sensível a ele", () => {
    // Medido em 10/08/2026: `andre felipe` devolveu 0 arquivos e `andré felipe`
    // devolveu 28. Dobrar o acento aqui cegava a busca em pt-BR.
    expect(buildSearchTerm("Ressuscita-me Acústico")).toBe("ressuscita acústico");
    expect(buildSearchTerm("André e Felipe")).toBe("andré felipe");
  });

  it("reconhece palavra de ruído mesmo acentuada", () => {
    expect(buildSearchTerm("Forte É o Meu Deus")).toBe("forte deus");
  });

  it("devolve o termo original quando sobraria nada", () => {
    expect(buildSearchTerm("e o de")).toBe("e o de");
  });
});

describe("buildVariants", () => {
  it("uma busca vira artista+título, título, o que foi digitado e o artista", () => {
    expect(
      buildVariants({ raw: "acelera e pisa andre e felipe", title: "Acelera e Pisa (Ao Vivo)", artist: "André e Felipe" })
    ).toEqual([
      "andré felipe acelera pisa",
      "andre felipe acelera pisa",
      "acelera pisa",
      "acelera pisa andre felipe",
    ]);
  });

  it("inclui a forma sem acento como variação própria", () => {
    // No Soulseek "andré" e "andre" acham conjuntos DIFERENTES de arquivo:
    // 28 e 0 arquivos, medido em 10/08/2026.
    expect(buildVariants({ raw: "André e Felipe" })).toEqual(["andré felipe", "andre felipe"]);
  });

  it("sem correção e sem acento, uma variação só", () => {
    expect(buildVariants({ raw: "faz chover" })).toEqual(["faz chover"]);
  });

  it("não repete variação igual", () => {
    expect(buildVariants({ raw: "faz chover", title: "Faz Chover", artist: "" })).toEqual(["faz chover"]);
  });

  it("nunca passa de quatro buscas por pedido do usuário", () => {
    const variacoes = buildVariants({
      raw: "coração igual ao teu julliany",
      title: "AH, JESUS / CORAÇÃO IGUAL AO TEU",
      artist: "Julliany Souza",
    });
    expect(variacoes).toHaveLength(4);
  });
});

describe("retryTerm", () => {
  it("primeira variação é tirar o acento — é a causa mais comum de zero", () => {
    expect(retryTerm("andré felipe acelera")).toBe("andre felipe acelera");
  });

  it("sem acento, encurta", () => {
    expect(retryTerm("forte deus eula")).toBe("forte deus");
  });

  it("sem acento e já curto, não há o que tentar", () => {
    expect(retryTerm("faz chover")).toBe(null);
  });
});

describe("shorterTerm", () => {
  it("fica com as duas palavras mais longas, na ordem em que apareceram", () => {
    expect(shorterTerm("forte deus eula")).toBe("forte deus");
    expect(shorterTerm("faz chover acustico")).toBe("acustico chover");
  });

  it("não oferece encurtar o que já tem duas palavras", () => {
    expect(shorterTerm("faz chover")).toBe(null);
    expect(shorterTerm("chover")).toBe(null);
  });
});

describe("withinEditDistance", () => {
  it("aceita erro dentro do limite", () => {
    expect(withinEditDistance("julliany", "juliane", 2)).toBe(true);
    expect(withinEditDistance("acustico", "acustica", 1)).toBe(true);
  });

  it("recusa erro além do limite", () => {
    expect(withinEditDistance("julliany", "juliane", 1)).toBe(false);
    expect(withinEditDistance("jesus", "chover", 2)).toBe(false);
  });

  it("palavra igual passa com limite zero", () => {
    expect(withinEditDistance("jesus", "jesus", 0)).toBe(true);
    expect(withinEditDistance("jesus", "jesuz", 0)).toBe(false);
  });
});

describe("editBudget", () => {
  it("palavra curta não tolera erro nenhum", () => {
    // Com 1 de folga, "ana" casaria "ama", "asa" e "uma".
    expect(editBudget("ana")).toBe(0);
    expect(editBudget("faz")).toBe(0);
  });

  it("palavra média tolera um, longa tolera dois", () => {
    expect(editBudget("chove")).toBe(1);
    expect(editBudget("julliany")).toBe(2);
  });
});

describe("titleRelevance", () => {
  it("conta quantos termos da busca estão no título, sem ligar para acento", () => {
    expect(titleRelevance("Há Jesus", "ha jesus")).toBe(2);
    expect(titleRelevance("Ha Jesus", "há jesus")).toBe(2);
  });

  it("dá nota menor ao título que só casa parte da busca", () => {
    expect(titleRelevance("Zeros And Ones", "ha jesus")).toBe(0);
    // "ha" não pode casar dentro de "Rhapsody": foi assim que rock inglês
    // subiu no lugar da faixa pedida.
    expect(titleRelevance("Jesus Rhapsody", "ha jesus")).toBe(1);
    expect(titleRelevance("The Jesus Haircut", "ha jesus")).toBe(1);
  });

  it("casa por começo de palavra de 4 letras ou mais", () => {
    expect(titleRelevance("Faz Chover Acústico", "chover acust")).toBe(2);
  });

  it("casa termo curto só como palavra inteira", () => {
    expect(titleRelevance("Há Jesus", "ha")).toBe(1);
    expect(titleRelevance("Rhapsody", "ha")).toBe(0);
  });

  it("casa mesmo com o nome escrito errado", () => {
    expect(titleRelevance("Ah Jesus - Julliany Souza", "jesus juliane")).toBe(2);
  });

  it("palavra repetida no termo não conta em dobro", () => {
    // O termo de ranking junta título corrigido + o que foi digitado.
    expect(titleRelevance("Há Jesus", "jesus jesus jesus")).toBe(1);
  });

  it("busca vazia não dá relevância a ninguém", () => {
    expect(titleRelevance("Qualquer Coisa", "   ")).toBe(0);
  });
});

describe("rankCandidates por relevância", () => {
  it("põe o título que casa a busca na frente de quem casa só a pasta", () => {
    // Caso real de 10/08/2026: "Ha Jesus" abriu com Jesus Jones em FLAC e slot
    // livre, enquanto a faixa pedida ficava fora da tela.
    const jesusJones = candidatesFrom([
      resposta({
        username: "gringo",
        hasFreeUploadSlot: true,
        queueLength: 0,
        files: [{ filename: "Jesus Jones\\01 - Zeros And Ones.flac", size: 25_000_000 }],
      }),
    ]);
    const pedida = candidatesFrom([
      resposta({
        username: "br",
        hasFreeUploadSlot: false,
        queueLength: 12,
        files: [{ filename: "Gospel\\07 - Há Jesus.mp3", size: 8_000_000, bitRate: 320 }],
      }),
    ]);

    const ordenado = rankCandidates([...jesusJones, ...pedida], 10, "ha jesus");
    expect(ordenado.map((c) => c.title)).toEqual(["Há Jesus", "Zeros And Ones"]);
  });

  it("com relevância igual, o título mais enxuto ganha do medley", () => {
    // Caso real de 10/08/2026: o medley em FLAC vinha antes da faixa exata,
    // porque os dois casavam "deus" e "forte" e o FLAC ganhava no desempate.
    const medley = candidatesFrom([
      resposta({
        username: "medley",
        files: [
          { filename: "p\\Deus Forte Como Jeova Guarda o Contato Baiao Forca e Dominio.flac", size: 41_000_000 },
        ],
      }),
    ]);
    const exata = candidatesFrom([
      resposta({
        username: "exata",
        files: [{ filename: "p\\Regis Danese - O Meu Deus E Forte.mp3", size: 4_500_000, bitRate: 128 }],
      }),
    ]);

    const ordenado = rankCandidates([...medley, ...exata], 10, "deus forte");
    expect(ordenado.map((c) => c.username)).toEqual(["exata", "medley"]);
  });

  it("sem termo mantém a ordem por quem entrega", () => {
    const ordenado = rankCandidates([...comFila, ...livre], 10);
    expect(ordenado.map((c) => c.username)).toEqual(["rapido", "lento"]);
  });
});

describe("findFile", () => {
  it("devolve o tamanho exato em bytes que o par reportou", () => {
    expect(findFile([resposta()], "vizinho", REMOTO)).toEqual({ filename: REMOTO, size: 4_296_884 });
  });

  it("não confunde arquivo de mesmo nome em outro usuário", () => {
    expect(findFile([resposta()], "estranho", REMOTO)).toBe(null);
  });

  it("devolve nulo quando o arquivo não está mais na busca", () => {
    expect(findFile([resposta()], "vizinho", "p\\outra.mp3")).toBe(null);
  });
});

describe("readTrackSearch com variações", () => {
  const estados: Record<string, string> = { a: "Completed, TimedOut", b: "InProgress" };
  const client: SlskdClient = {
    startSearch: async () => "a",
    search: async (id) => ({
      state: estados[id],
      fileCount: 5,
      responseCount: 1,
      searchText: "faz chover",
    }),
    responses: async (id) =>
      id === "a"
        ? [resposta({ files: [{ filename: "p\\01 - Faz Chover.mp3", size: 1, bitRate: 320 }] })]
        : [resposta({ files: [{ filename: "p\\02 - Outra.mp3", size: 1, bitRate: 320 }] })],
    enqueue: async () => undefined,
    downloads: async () => [],
  };

  it("mostra o que já fechou sem esperar a variação mais lenta", async () => {
    const view = await readTrackSearch(client, ["a", "b"]);

    // Esperar todas deixaria a tela vazia por mais de um minuto.
    expect(view.tracks.map((t) => t.title)).toEqual(["Faz Chover"]);
    expect(view.complete).toBe(false);
    expect(view.found).toBe(10);
  });

  it("não oferece variação enquanto ainda pode chegar resultado", async () => {
    // Termo com acento: aqui `retryTerm` TEM o que oferecer (a forma sem
    // acento), então um null aqui só pode vir da regra "ainda não terminou".
    const vazio: SlskdClient = {
      ...client,
      search: async (id) => ({
        state: estados[id],
        fileCount: 0,
        responseCount: 0,
        searchText: "andré felipe acelera",
      }),
      responses: async () => [],
    };
    expect((await readTrackSearch(vazio, ["a", "b"])).suggestion).toBe(null);

    // E quando as duas fecham, aí sim oferece.
    const tudoFechado: SlskdClient = {
      ...vazio,
      search: async () => ({
        state: "Completed, TimedOut",
        fileCount: 0,
        responseCount: 0,
        searchText: "andré felipe acelera",
      }),
    };
    expect((await readTrackSearch(tudoFechado, ["a", "b"])).suggestion).toBe("andre felipe acelera");
  });

  it("quando todas fecham, junta tudo e diz que terminou", async () => {
    estados.b = "Completed, ResponseLimitReached";
    const view = await readTrackSearch(client, ["a", "b"]);

    expect(view.complete).toBe(true);
    expect(view.tracks.map((t) => t.title).sort()).toEqual(["Faz Chover", "Outra"]);
  });
});

describe("readTrackSearch", () => {
  it("com a busca fechada devolve as faixas rankeadas", async () => {
    const { client } = clienteFalso(
      { state: "Completed, TimedOut", fileCount: 153, responseCount: 13, searchText: "poder" },
      [resposta()]
    );
    const view = await readTrackSearch(client, ["busca-1"]);

    expect(view.complete).toBe(true);
    expect(view.found).toBe(153);
    expect(view.tracks).toHaveLength(1);
    expect(view.tracks[0].title).toBe("O Poder do Teu Amor");
  });

  it("em andamento devolve só o contador — /responses mente com lista vazia", async () => {
    const { client, chamadas } = clienteFalso(
      { state: "InProgress", fileCount: 153, responseCount: 13, searchText: "poder" },
      [resposta()]
    );
    const view = await readTrackSearch(client, ["busca-1"]);

    // Medido em 10/08/2026: o slskd já contava 153 arquivos e /responses ainda
    // devolvia []. Ler ali no meio faria a tela dizer "nada encontrado" numa
    // busca que estava cheia de resultado.
    expect(chamadas.responses).toBe(0);
    expect(view.complete).toBe(false);
    expect(view.found).toBe(153);
    expect(view.tracks).toEqual([]);
  });

  it("sem resultado oferece uma busca mais curta", async () => {
    const { client } = clienteFalso(
      { state: "Completed, TimedOut", fileCount: 0, responseCount: 0, searchText: "forte deus eula" },
      []
    );
    const view = await readTrackSearch(client, ["busca-1"]);

    // Zero resultado quase sempre é palavra demais: cada uma filtra em AND.
    expect(view.suggestion).toBe("forte deus");
    expect(view.term).toBe("forte deus eula");
  });

  it("com resultado não oferece encurtar nada", async () => {
    const { client } = clienteFalso(
      { state: "Completed, TimedOut", fileCount: 1, responseCount: 1, searchText: "poder teu amor" },
      [resposta()]
    );
    const view = await readTrackSearch(client, ["busca-1"]);

    expect(view.tracks).toHaveLength(1);
    expect(view.suggestion).toBe(null);
  });

  it("busca fechada sem ninguém com o arquivo devolve lista vazia", async () => {
    const { client } = clienteFalso({ state: "Completed, TimedOut", fileCount: 0, responseCount: 0, searchText: "juliane" }, []);
    const view = await readTrackSearch(client, ["busca-1"]);

    expect(view.complete).toBe(true);
    expect(view.found).toBe(0);
    expect(view.tracks).toEqual([]);
  });
});
