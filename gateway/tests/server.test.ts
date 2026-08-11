import { mkdtemp, readdir, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeEach, describe, it, expect } from "vitest";
import {
  buildServer,
  clearRejectionsCache,
  clearTrackedDownloads,
  hasActiveDownload,
  viewDownload,
  type DownloadView,
} from "../src/server";
import type { LidarrClient } from "../src/lidarr";
import { encodeCandidateId, type SlskdClient } from "../src/slskd";

beforeEach(() => {
  clearRejectionsCache();
  clearTrackedDownloads();
});

const album = {
  id: 1,
  foreignAlbumId: "abc",
  title: "Acústico MTV",
  monitored: true,
  artist: { artistName: "Cássia Eller" },
  statistics: { trackFileCount: 0, totalTrackCount: 14 },
};

function fakeLidarr(overrides: Partial<LidarrClient> = {}): LidarrClient {
  return {
    search: async () => [
      {
        album: {
          title: "Acústico MTV",
          foreignAlbumId: "abc",
          releaseDate: "2001-01-01",
          artist: { artistName: "Cássia Eller", foreignArtistId: "art1" },
        },
      },
    ],
    albums: async () => [album],
    album: async () => album,
    queue: async () => ({ records: [] }),
    releases: async () => [],
    addAlbum: async () => ({ id: 7 }),
    monitor: async () => ({}),
    artist: async () => ({ id: 1, monitored: true }),
    monitorArtist: async () => ({}),
    grabRelease: async () => ({}),
    removeFromQueue: async () => ({}),
    unmonitor: async () => ({}),
    command: async () => ({}),
    ...overrides,
  } as LidarrClient;
}

const token = "segredo";
const auth = { authorization: `Bearer ${token}` };

describe("som-gateway", () => {
  it("health responde sem token", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("catalog sem token responde 401", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/catalog?q=cassia" });
    expect(res.statusCode).toBe(401);
  });

  it("catalog com token errado responde 401", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/catalog?q=cassia", headers: { authorization: "Bearer outro" } });
    expect(res.statusCode).toBe(401);
  });

  it("catalog com token certo devolve álbuns normalizados", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/catalog?q=cassia", headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().albums).toEqual([
      { mbid: "abc", artistMbid: "art1", title: "Acústico MTV", artist: "Cássia Eller", year: 2001 },
    ]);
  });

  it("catalog sem q responde 400", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/catalog", headers: auth });
    expect(res.statusCode).toBe(400);
  });

  it("rota fora do contrato responde 404 mesmo com token", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/api/v1/system/status", headers: auth });
    expect(res.statusCode).toBe(404);
  });

  it("requests devolve o status mapeado", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(res.statusCode).toBe(200);
    const [first] = res.json().requests;
    expect(first.status).toBe("searching");
    expect(first.title).toBe("Acústico MTV");
  });

  it("requests propaga a rejeição como motivo da falha", async () => {
    const lidarr = fakeLidarr({
      releases: async () => [{ rejections: ["SlskdDownloadProtocol is not enabled for this artist"] }],
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    const [first] = res.json().requests;
    expect(first.status).toBe("failed");
    expect(first.failureReason).toBe("SlskdDownloadProtocol is not enabled for this artist");
  });

  it("requests não consulta releases de álbum já completo", async () => {
    let releasesCalls = 0;
    const lidarr = fakeLidarr({
      albums: async () => [{ ...album, statistics: { trackFileCount: 14, totalTrackCount: 14 } }],
      releases: async () => {
        releasesCalls += 1;
        return [];
      },
    });
    const app = buildServer({ lidarr, token });
    await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(releasesCalls).toBe(0);
  });

  it("requests ignora álbum não monitorado", async () => {
    const lidarr = fakeLidarr({ albums: async () => [{ ...album, monitored: false }] });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(res.json().requests).toEqual([]);
  });

  it("POST requests adiciona, monitora e dispara a busca nessa ordem", async () => {
    const calls: string[] = [];
    const lidarr = fakeLidarr({
      // estante sem o mbid pedido, para forçar a criação
      albums: async () => [],
      addAlbum: async () => {
        calls.push("add");
        return { id: 7 };
      },
      monitor: async () => {
        calls.push("monitor");
        return {};
      },
      // desmonitorado na primeira leitura, monitorado depois do PUT
      album: async () => ({
        ...album,
        monitored: calls.includes("monitor"),
        artistId: 1,
        artist: { ...album.artist, id: 1, monitored: true },
      }),
      command: async (name: string) => {
        calls.push(`command:${name}`);
        return {};
      },
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({
      method: "POST",
      url: "/requests",
      headers: auth,
      payload: { albumMbid: "abc", artistMbid: "art1", title: "Acústico MTV" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: "7", monitoring: "confirmed" });
    expect(calls).toEqual(["add", "monitor", "command:AlbumSearch"]);
  });

  it("POST requests sem albumMbid responde 400", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token, sleep: async () => {} });
    const res = await app.inject({ method: "POST", url: "/requests", headers: auth, payload: { title: "x" } });
    expect(res.statusCode).toBe(400);
  });

  it("reaplica o monitoramento quando o refresh do Lidarr o desfaz", async () => {
    let monitorCalls = 0;
    let readCalls = 0;
    const lidarr = fakeLidarr({
      addAlbum: async () => ({ id: 7 }),
      monitor: async () => {
        monitorCalls += 1;
        return {};
      },
      // O refresh do artista só solta o monitoramento na terceira leitura.
      album: async () => {
        readCalls += 1;
        return {
          ...album,
          monitored: readCalls >= 5,
          artistId: 1,
          artist: { ...album.artist, id: 1, monitored: true },
        };
      },
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({
      method: "POST",
      url: "/requests",
      headers: auth,
      payload: { albumMbid: "abc" },
    });
    expect(res.statusCode).toBe(200);
    expect(monitorCalls).toBeGreaterThanOrEqual(1);
  });

  it("responde aceito com monitoring pending quando o Lidarr demora", async () => {
    const lidarr = fakeLidarr({
      addAlbum: async () => ({ id: 7 }),
      album: async () => ({ ...album, monitored: false, artistId: 1, artist: { ...album.artist, id: 1, monitored: false } }),
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({
      method: "POST",
      url: "/requests",
      headers: auth,
      payload: { albumMbid: "abc" },
    });
    // Não bloqueia o usuário: responde aceito e continua tentando por fora.
    expect(res.statusCode).toBe(200);
    expect(res.json().monitoring).toBe("pending");
  });

  it("nao dispara a busca sincrona se o monitoramento nao confirmou", async () => {
    const commands: string[] = [];
    const lidarr = fakeLidarr({
      addAlbum: async () => ({ id: 7 }),
      album: async () => ({ ...album, monitored: false, artistId: 1, artist: { ...album.artist, id: 1, monitored: false } }),
      command: async (name: string) => {
        commands.push(name);
        return {};
      },
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    await app.inject({ method: "POST", url: "/requests", headers: auth, payload: { albumMbid: "abc" } });
    expect(commands).toEqual([]);
  });

  it("reaproveita o album que ja existe no Lidarr em vez de criar de novo", async () => {
    let addCalls = 0;
    const lidarr = fakeLidarr({
      albums: async () => [{ ...album, id: 42, foreignAlbumId: "abc", monitored: false }],
      addAlbum: async () => {
        addCalls += 1;
        return { id: 99 };
      },
      album: async () => ({ ...album, monitored: true, artistId: 1, artist: { ...album.artist, id: 1, monitored: true } }),
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({
      method: "POST",
      url: "/requests",
      headers: auth,
      payload: { albumMbid: "abc" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: "42", monitoring: "confirmed" });
    expect(addCalls).toBe(0);
  });

  it("cria o album quando o mbid nao existe na estante", async () => {
    let addCalls = 0;
    const lidarr = fakeLidarr({
      albums: async () => [{ ...album, id: 42, foreignAlbumId: "outro-mbid" }],
      addAlbum: async () => {
        addCalls += 1;
        return { id: 99 };
      },
      album: async () => ({ ...album, monitored: true, artistId: 1, artist: { ...album.artist, id: 1, monitored: true } }),
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({
      method: "POST",
      url: "/requests",
      headers: auth,
      payload: { albumMbid: "abc" },
    });
    expect(res.json()).toEqual({ id: "99", monitoring: "confirmed" });
    expect(addCalls).toBe(1);
  });

  it("release aprovada silencia as rejeicoes das outras", async () => {
    const lidarr = fakeLidarr({
      releases: async () => [
        { approved: false, rejections: ["MP3-128 is not wanted in profile"] },
        { approved: true, rejections: [] },
      ],
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    const [first] = res.json().requests;
    expect(first.status).toBe("searching");
    expect(first.failureReason).toBe(null);
  });

  it("sem nenhuma release aprovada o motivo aparece", async () => {
    const lidarr = fakeLidarr({
      releases: async () => [
        { approved: false, rejections: ["Incomplete release: 1 audio files for an album with 12 tracks"] },
        { approved: false, rejections: ["MP3-128 is not wanted in profile"] },
      ],
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    const [first] = res.json().requests;
    expect(first.status).toBe("failed");
    expect(first.failureReason).toBe("Incomplete release: 1 audio files for an album with 12 tracks");
  });

  it("monitora o artista tambem, senao o refresh desfaz o album", async () => {
    let artistMonitorCalls = 0;
    let reads = 0;
    const lidarr = fakeLidarr({
      albums: async () => [],
      addAlbum: async () => ({ id: 7 }),
      monitorArtist: async () => {
        artistMonitorCalls += 1;
        return {};
      },
      album: async () => {
        reads += 1;
        // O artista aparece desmonitorado até alguém consertar.
        return {
          ...album,
          monitored: true,
          artistId: 1,
          artist: { ...album.artist, id: 1, monitored: artistMonitorCalls > 0 },
        };
      },
    });
    const app = buildServer({ lidarr, token, sleep: async () => {} });
    const res = await app.inject({ method: "POST", url: "/requests", headers: auth, payload: { albumMbid: "abc" } });
    expect(res.statusCode).toBe(200);
    expect(artistMonitorCalls).toBe(1);
    expect(reads).toBeGreaterThanOrEqual(2);
  });

  it("nao consulta o indexer de novo dentro do TTL do cache", async () => {
    let releaseCalls = 0;
    const lidarr = fakeLidarr({
      releases: async () => {
        releaseCalls += 1;
        return [{ approved: false, rejections: ["MP3-128 is not wanted in profile"] }];
      },
    });
    let clock = 1_000_000;
    const app = buildServer({ lidarr, token, now: () => clock });

    await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(releaseCalls).toBe(1);

    // segunda chamada 30s depois: cache ainda vale
    clock += 30_000;
    const res = await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(releaseCalls).toBe(1);
    expect(res.json().requests[0].failureReason).toBe("MP3-128 is not wanted in profile");
  });

  it("consulta o indexer de novo depois do TTL", async () => {
    let releaseCalls = 0;
    const lidarr = fakeLidarr({
      releases: async () => {
        releaseCalls += 1;
        return [];
      },
    });
    let clock = 1_000_000;
    const app = buildServer({ lidarr, token, now: () => clock });

    await app.inject({ method: "GET", url: "/requests", headers: auth });
    clock += 5 * 60 * 1000 + 1;
    await app.inject({ method: "GET", url: "/requests", headers: auth });
    expect(releaseCalls).toBe(2);
  });

  it("releases lista o que existe com tamanho e qualidade", async () => {
    const lidarr = fakeLidarr({
      releases: async () => [
        {
          guid: "g1",
          title: "Aline Barros - O Poder do Teu Amor [FLAC]",
          size: 314572800,
          quality: { quality: { name: "FLAC" } },
          approved: true,
          rejections: [],
        },
        {
          guid: "g2",
          title: "coletanea gospel mp3 128",
          size: 5242880,
          quality: { quality: { name: "MP3-128" } },
          approved: false,
          rejections: ["MP3-128 is not wanted in profile"],
        },
      ],
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "GET", url: "/releases?albumId=5", headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().releases).toEqual([
      {
        guid: "g1",
        title: "Aline Barros - O Poder do Teu Amor [FLAC]",
        sizeMb: 300,
        quality: "FLAC",
        approved: true,
        rejection: null,
      },
      {
        guid: "g2",
        title: "coletanea gospel mp3 128",
        sizeMb: 5,
        quality: "MP3-128",
        approved: false,
        rejection: "MP3-128 is not wanted in profile",
      },
    ]);
  });

  it("releases sem albumId responde 400", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "GET", url: "/releases", headers: auth });
    expect(res.statusCode).toBe(400);
  });

  it("grab manda a release escolhida para o Lidarr", async () => {
    let grabbed: any = null;
    const lidarr = fakeLidarr({
      releases: async () => [
        { guid: "g1", title: "a", size: 1, quality: {}, approved: true, rejections: [] },
        { guid: "g2", title: "b", size: 2, quality: {}, approved: true, rejections: [] },
      ],
      grabRelease: async (release: unknown) => {
        grabbed = release;
        return {};
      },
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({
      method: "POST",
      url: "/releases/grab",
      headers: auth,
      payload: { albumId: 5, guid: "g2" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ grabbed: "g2" });
    expect(grabbed.guid).toBe("g2");
  });

  it("grab de guid inexistente responde 404 e nao chama o Lidarr", async () => {
    let calls = 0;
    const lidarr = fakeLidarr({
      releases: async () => [{ guid: "g1", title: "a", size: 1, quality: {}, approved: true, rejections: [] }],
      grabRelease: async () => {
        calls += 1;
        return {};
      },
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({
      method: "POST",
      url: "/releases/grab",
      headers: auth,
      payload: { albumId: 5, guid: "nao-existe" },
    });
    expect(res.statusCode).toBe(404);
    expect(calls).toBe(0);
  });

  it("rescue move o download para a biblioteca e avisa o Navidrome", async () => {
    const root = await mkdtemp(join(tmpdir(), "som-gw-"));
    const download = join(root, "dl", "Fernandinho Acustico");
    const library = join(root, "musicas");
    await mkdir(download, { recursive: true });
    await mkdir(library, { recursive: true });
    await writeFile(join(download, "01.mp3"), "audio");

    let avisou = 0;
    const lidarr = fakeLidarr({
      album: async () => ({ ...album, title: "Fernandinho Acústico", artist: { artistName: "Fernandinho" } }),
      queue: async () => ({ records: [{ id: 77, albumId: 1, outputPath: download }] }),
    });
    const app = buildServer({
      lidarr,
      token,
      libraryRoot: library,
      notifyNavidrome: async () => {
        avisou += 1;
      },
    });

    const res = await app.inject({ method: "POST", url: "/rescue", headers: auth, payload: { albumId: 1 } });
    expect(res.statusCode).toBe(200);
    expect(res.json().moved).toBe(1);
    expect(avisou).toBe(1);
    expect(await readdir(join(library, "Fernandinho", "Fernandinho Acústico"))).toEqual(["01.mp3"]);
  });

  it("rescue sem nada na fila ainda desmonitora e responde 200", async () => {
    let desmonitorado: number[] | null = null;
    const lidarr = fakeLidarr({
      queue: async () => ({ records: [] }),
      unmonitor: async (ids: number[]) => {
        desmonitorado = ids;
        return {};
      },
    });
    const app = buildServer({ lidarr, token });
    const res = await app.inject({ method: "POST", url: "/rescue", headers: auth, payload: { albumId: 1 } });
    expect(res.statusCode).toBe(200);
    expect(res.json().moved).toBe(0);
    expect(desmonitorado).toEqual([1]);
  });

  it("rescue sem albumId responde 400", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token });
    const res = await app.inject({ method: "POST", url: "/rescue", headers: auth, payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it("rescue tira o item da fila para o estado nao mentir", async () => {
    const root = await mkdtemp(join(tmpdir(), "som-gw2-"));
    const download = join(root, "dl");
    const library = join(root, "musicas");
    await mkdir(download, { recursive: true });
    await mkdir(library, { recursive: true });
    await writeFile(join(download, "01.mp3"), "audio");

    let removido: number | null = null;
    const lidarr = fakeLidarr({
      album: async () => ({ ...album, title: "Album", artist: { artistName: "Artista" } }),
      queue: async () => ({ records: [{ id: 77, albumId: 1, outputPath: download }] }),
      removeFromQueue: async (id: number) => {
        removido = id;
        return {};
      },
    });
    const app = buildServer({ lidarr, token, libraryRoot: library, notifyNavidrome: async () => {} });
    const res = await app.inject({ method: "POST", url: "/rescue", headers: auth, payload: { albumId: 1 } });
    expect(res.statusCode).toBe(200);
    expect(removido).toBe(77);
  });

  it("rescue desmonitora o album para o pedido nao ficar eterno", async () => {
    const root = await mkdtemp(join(tmpdir(), "som-gw3-"));
    const download = join(root, "dl");
    const library = join(root, "musicas");
    await mkdir(download, { recursive: true });
    await mkdir(library, { recursive: true });
    await writeFile(join(download, "01.mp3"), "audio");

    let desmonitorado: number[] | null = null;
    const lidarr = fakeLidarr({
      album: async () => ({ ...album, title: "Album", artist: { artistName: "Artista" } }),
      queue: async () => ({ records: [{ id: 5, albumId: 1, outputPath: download }] }),
      unmonitor: async (ids: number[]) => {
        desmonitorado = ids;
        return {};
      },
    });
    const app = buildServer({ lidarr, token, libraryRoot: library, notifyNavidrome: async () => {} });
    await app.inject({ method: "POST", url: "/rescue", headers: auth, payload: { albumId: 1 } });
    expect(desmonitorado).toEqual([1]);
  });
});

function fakeSlskd(overrides: Partial<SlskdClient> = {}): SlskdClient {
  return {
    startSearch: async () => "busca-1",
    search: async () => ({
      state: "Completed, TimedOut",
      fileCount: 1,
      responseCount: 1,
      searchText: "ressuscita",
    }),
    responses: async () => [
      {
        username: "vizinho",
        hasFreeUploadSlot: true,
        queueLength: 0,
        files: [
          { filename: "p\\Aline\\01 - Ressuscita-me.mp3", size: 8_000_000, bitRate: 320 },
          { filename: "p\\Aline\\02 - Ressuscita-me.mp3", size: 8_000_000, bitRate: 320 },
        ],
      },
    ],
    enqueue: async () => ({}),
    downloads: async () => [],
    ...overrides,
  };
}

// `suggest` fixo: sem isto o teste consultaria o MusicBrainz de verdade — rede
// dentro de teste é falha intermitente disfarçada.
const semEspera = {
  sleep: async () => undefined,
  now: () => 0,
  suggest: async () => [] as { title: string; artist: string }[],
};

describe("busca de faixa", () => {
  it("abre a busca e devolve o id para a tela acompanhar", async () => {
    let pedido: string | null = null;
    const slskd = fakeSlskd({
      startSearch: async (texto) => {
        pedido = texto;
        return "busca-7";
      },
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });
    const res = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "ressuscita me" },
    });

    expect(res.statusCode).toBe(200);
    // "me" cai por ter 2 letras: no Soulseek cada palavra é um filtro AND, e
    // palavra curta só reduz o resultado.
    expect(res.json()).toEqual({
      searchId: "busca-7",
      term: "ressuscita",
      corrected: null,
      variants: ["ressuscita"],
    });
    expect(pedido).toBe("ressuscita");
  });

  it("lê o resultado da busca já fechada", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), slskd: fakeSlskd(), token, ...semEspera });
    const res = await app.inject({ method: "GET", url: "/tracks/search/busca-1", headers: auth });

    expect(res.statusCode).toBe(200);
    const corpo = res.json() as { tracks: { title: string }[]; complete: boolean; found: number };
    expect(corpo.complete).toBe(true);
    expect(corpo.found).toBe(1);
    expect(corpo.tracks).toHaveLength(1);
    expect(corpo.tracks[0].title).toBe("Ressuscita-me");
  });

  it("ordena pelo que o usuário digitou, não pelo termo enxuto da busca", async () => {
    // "meu" sai da busca (é um AND a mais no Soulseek) mas continua valendo na
    // ordenação: é o que separa "O Meu Deus É Forte" de um "Deus Forte" solto.
    const slskd = fakeSlskd({
      search: async () => ({
        state: "Completed, TimedOut",
        fileCount: 2,
        responseCount: 1,
        searchText: "deus forte",
      }),
      responses: async () => [
        {
          username: "vizinho",
          hasFreeUploadSlot: true,
          queueLength: 0,
          files: [
            { filename: "p\\Deus Forte.mp3", size: 1, bitRate: 320 },
            { filename: "p\\O Meu Deus E Forte.mp3", size: 1, bitRate: 128 },
          ],
        },
      ],
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });

    const aberta = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "O Meu Deus É Forte" },
    });
    const { searchId } = aberta.json() as { searchId: string };
    const res = await app.inject({ method: "GET", url: `/tracks/search/${searchId}`, headers: auth });

    const corpo = res.json() as { tracks: { title: string }[] };
    expect(corpo.tracks.map((t) => t.title)).toEqual(["O Meu Deus E Forte", "Deus Forte"]);
  });

  it("corrige o nome errado antes de buscar — busca com artista + título", async () => {
    const pedidos: string[] = [];
    const slskd = fakeSlskd({
      startSearch: async (texto) => {
        pedidos.push(texto);
        return pedidos.length === 1 ? "busca-9" : `busca-9-${pedidos.length}`;
      },
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      sleep: async () => undefined,
      now: () => 0,
      // Caso real de 10/08/2026: "juliane" não existe no Soulseek; a artista é
      // Julliany Souza, e sem corrigir o nome a busca literal nunca acha.
      suggest: async () => [{ title: "AH, JESUS / CORAÇÃO IGUAL AO TEU", artist: "Julliany Souza" }],
    });

    const res = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "ha jesus juliane" },
    });

    const corpo = res.json() as { searchId: string; term: string; variants: string[] };
    expect(corpo.searchId).toBe("busca-9");
    expect(corpo.term).toBe("julliany souza jesus coração igual");
    // Quatro variações, e o slskd recebe uma POST por vez.
    expect(pedidos).toEqual([
      "julliany souza jesus coração igual",
      "julliany souza jesus coracao igual",
      "jesus coração igual",
      "jesus coracao igual",
    ]);
  });

  it("sem acento no termo, não abre busca irmã à toa", async () => {
    const pedidos: string[] = [];
    const slskd = fakeSlskd({
      startSearch: async (texto) => {
        pedidos.push(texto);
        return `busca-${pedidos.length}`;
      },
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });

    await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "faz chover" },
    });

    expect(pedidos).toEqual(["faz chover"]);
  });

  it("irmã que falha (429 do slskd) não derruba a busca principal", async () => {
    let tentativas = 0;
    const slskd = fakeSlskd({
      startSearch: async () => {
        tentativas += 1;
        if (tentativas === 2) throw new Error("slskd /searches respondeu 429");
        return "busca-só";
      },
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });

    const res = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "André e Felipe" },
    });

    expect(res.statusCode).toBe(200);
    expect((res.json() as { searchId: string }).searchId).toBe("busca-só");
    expect(tentativas).toBe(2);
  });

  it("junta o resultado das duas buscas e só termina quando as duas fecham", async () => {
    const respostaAcentuada = {
      username: "comAcento",
      hasFreeUploadSlot: true,
      queueLength: 0,
      files: [{ filename: "p\\André e Felipe - Acelera e Pisa.mp3", size: 1, bitRate: 320 }],
    };
    const respostaSemAcento = {
      username: "semAcento",
      hasFreeUploadSlot: true,
      queueLength: 0,
      files: [{ filename: "p\\Andre e Felipe - Acelera.mp3", size: 1, bitRate: 320 }],
    };
    const estados: Record<string, string> = { "busca-1": "Completed, TimedOut", "busca-2": "InProgress" };
    let abertas = 0;
    const slskd = fakeSlskd({
      startSearch: async () => `busca-${(abertas += 1)}`,
      search: async (id) => ({
        state: estados[id] ?? "Completed, TimedOut",
        fileCount: 1,
        responseCount: 1,
        searchText: "andré felipe acelera",
      }),
      responses: async (id) => [id === "busca-1" ? respostaAcentuada : respostaSemAcento],
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });

    await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "André e Felipe Acelera" },
    });

    // Irmã ainda correndo: não pode dizer que terminou nem esconder metade.
    const parcial = await app.inject({ method: "GET", url: "/tracks/search/busca-1", headers: auth });
    expect((parcial.json() as { complete: boolean; found: number }).complete).toBe(false);
    expect((parcial.json() as { found: number }).found).toBe(2);

    estados["busca-2"] = "Completed, TimedOut";
    const final = await app.inject({ method: "GET", url: "/tracks/search/busca-1", headers: auth });
    const titulos = (final.json() as { tracks: { title: string }[] }).tracks.map((t) => t.title);
    // A união traz as duas; a mais enxuta vem primeiro porque casa o mesmo
    // tanto com menos palavra sobrando.
    expect(titulos).toEqual([
      "Andre e Felipe - Acelera",
      "André e Felipe - Acelera e Pisa",
    ]);
  });

  it("não deixa palpite do catálogo sequestrar busca que nada tem a ver", async () => {
    let pedido: string | null = null;
    const slskd = fakeSlskd({
      startSearch: async (texto) => {
        pedido = texto;
        return "busca-10";
      },
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      sleep: async () => undefined,
      now: () => 0,
      suggest: async () => [{ title: "Personal Jesus", artist: "Karen Souza" }],
    });

    await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "faz chover" },
    });

    expect(pedido).toBe("faz chover");
  });

  it("catálogo fora do ar não impede a busca", async () => {
    let pedido: string | null = null;
    const slskd = fakeSlskd({
      startSearch: async (texto) => {
        pedido = texto;
        return "busca-11";
      },
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      sleep: async () => undefined,
      now: () => 0,
      suggest: async () => {
        throw new Error("deezer respondeu 503");
      },
    });

    const res = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "faz chover" },
    });

    expect(res.statusCode).toBe(200);
    expect(pedido).toBe("faz chover");
  });

  it("busca em andamento devolve contador sem faixa", async () => {
    const slskd = fakeSlskd({
      search: async () => ({ state: "InProgress", fileCount: 153, responseCount: 13, searchText: "x" }),
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });
    const res = await app.inject({ method: "GET", url: "/tracks/search/busca-1", headers: auth });

    const corpo = res.json() as { complete: boolean; found: number; tracks: unknown[] };
    expect(corpo.complete).toBe(false);
    expect(corpo.found).toBe(153);
    expect(corpo.tracks).toEqual([]);
  });

  it("busca sem q responde 400", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), slskd: fakeSlskd(), token, ...semEspera });
    const res = await app.inject({ method: "POST", url: "/tracks/search", headers: auth, payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it("busca sem slskd configurado responde 503 em vez de estourar", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), token, ...semEspera });
    const res = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "algo" },
    });
    expect(res.statusCode).toBe(503);
  });

  it("busca sem token responde 401", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), slskd: fakeSlskd(), token, ...semEspera });
    const res = await app.inject({ method: "POST", url: "/tracks/search", payload: { q: "algo" } });
    expect(res.statusCode).toBe(401);
  });

  it("download usa o tamanho REAL vindo da busca, não o que o cliente mandou", async () => {
    let pedido: { user: string; files: { filename: string; size: number }[] } | null = null;
    const slskd = fakeSlskd({
      enqueue: async (user, files) => {
        pedido = { user, files };
        return {};
      },
      downloads: async () => [],
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      ...semEspera,
      downloadsRoot: "/nao-existe-som-teste",
    });

    const id = encodeCandidateId("vizinho", "p\\Aline\\01 - Ressuscita-me.mp3");
    const res = await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id, searchId: "busca-1" },
    });

    expect(res.statusCode).toBe(200);
    // 8_000_000 é o tamanho que o fake da busca reporta. Arredondar (o que a
    // tela conhece é MB) fez o Soulseek abortar o download real em 0%.
    expect(pedido).toEqual({
      user: "vizinho",
      files: [{ filename: "p\\Aline\\01 - Ressuscita-me.mp3", size: 8_000_000 }],
    });
  });

  it("baixa faixa que veio de uma VARIAÇÃO, não só da busca principal", async () => {
    // Regressão real em produção (11/08/2026): com o fan-out a faixa exibida
    // pode ter vindo de qualquer das 4 variações, e procurar só no `searchId`
    // que a tela conhece fazia o download responder 404 em metade dos casos.
    const daVariacao = "p\\Andre\\01 - Acelera e Pisa.mp3";
    let pedido: { user: string; files: { filename: string; size: number }[] } | null = null;
    let abertas = 0;
    const slskd = fakeSlskd({
      // Ids distintos: as variações são buscas diferentes no slskd.
      startSearch: async () => (abertas += 1) === 1 ? "principal" : `variacao-${abertas}`,
      responses: async (id) =>
        id === "principal"
          ? []
          : [
              {
                username: "vizinho",
                hasFreeUploadSlot: true,
                queueLength: 0,
                files: [{ filename: daVariacao, size: 4_500_000, bitRate: 320 }],
              },
            ],
      enqueue: async (user, files) => {
        pedido = { user, files };
        return {};
      },
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      ...semEspera,
      downloadsRoot: "/nao-existe-som-teste",
    });

    // Abrir a busca é o que registra as variações no gateway.
    const aberta = await app.inject({
      method: "POST",
      url: "/tracks/search",
      headers: auth,
      payload: { q: "André e Felipe Acelera" },
    });
    const { searchId } = aberta.json() as { searchId: string };

    const res = await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id: encodeCandidateId("vizinho", daVariacao), searchId },
    });

    expect(res.statusCode).toBe(200);
    expect(pedido).toEqual({ user: "vizinho", files: [{ filename: daVariacao, size: 4_500_000 }] });
  });

  it("download de faixa que saiu da busca responde 404 sem enfileirar", async () => {
    let chamou = false;
    const slskd = fakeSlskd({
      enqueue: async () => {
        chamou = true;
        return {};
      },
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });
    const res = await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id: encodeCandidateId("outro", "p\\nao-existe.mp3"), searchId: "busca-1" },
    });

    expect(res.statusCode).toBe(404);
    expect(chamou).toBe(false);
  });

  it("download sem searchId responde 400 — sem ele não há tamanho confiável", async () => {
    const app = buildServer({ lidarr: fakeLidarr(), slskd: fakeSlskd(), token, ...semEspera });
    const res = await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id: encodeCandidateId("vizinho", "p\\Aline\\01 - Ressuscita-me.mp3") },
    });
    expect(res.statusCode).toBe(400);
  });

  it("download com id corrompido responde 400 e não chama o slskd", async () => {
    let chamou = false;
    const slskd = fakeSlskd({
      enqueue: async () => {
        chamou = true;
        return {};
      },
    });
    const app = buildServer({ lidarr: fakeLidarr(), slskd, token, ...semEspera });
    const res = await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id: Buffer.from("semArquivo", "utf8").toString("base64url"), searchId: "busca-1" },
    });

    expect(res.statusCode).toBe(400);
    expect(chamou).toBe(false);
  });

  it("lista só os downloads pedidos aqui, com progresso", async () => {
    const minha = "p\\Aline\\01 - Ressuscita-me.mp3";
    const slskd = fakeSlskd({
      downloads: async () => [
        {
          username: "vizinho",
          directories: [
            {
              files: [
                { filename: minha, state: "InProgress", percentComplete: 42.7 },
                // Item do Lidarr, parado remotamente desde a véspera na medição
                // real: aparecer aqui mostraria download alheio e deixaria a
                // varredura automática esperando por ele para sempre.
                { filename: "p\\lidarr\\Fernandinho.mp3", state: "Queued, Remotely" },
                { filename: minha.replace("01", "02"), state: "Completed, Succeeded", removed: true },
              ],
            },
          ],
        } as never,
      ],
    });
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd,
      token,
      ...semEspera,
      downloadsRoot: "/nao-existe-som-teste",
    });

    await app.inject({
      method: "POST",
      url: "/tracks/download",
      headers: auth,
      payload: { id: encodeCandidateId("vizinho", minha), searchId: "busca-1" },
    });
    const res = await app.inject({ method: "GET", url: "/tracks/downloads", headers: auth });

    const corpo = res.json() as { downloads: DownloadView[] };
    expect(corpo.downloads).toEqual([
      { title: "Ressuscita-me", state: "InProgress", percent: 43, done: false, failed: false },
    ]);
  });

  it("import move a faixa baixada para a biblioteca e avisa o Navidrome", async () => {
    const root = await mkdtemp(join(tmpdir(), "som-gw4-"));
    const origem = join(root, "downloads", "vizinho", "Aline Barros");
    const library = join(root, "musicas");
    await mkdir(origem, { recursive: true });
    await mkdir(library, { recursive: true });
    await writeFile(join(origem, "01 - Ressuscita-me.mp3"), "audio");

    let avisou = false;
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd: fakeSlskd(),
      token,
      ...semEspera,
      libraryRoot: library,
      downloadsRoot: join(root, "downloads"),
      notifyNavidrome: async () => {
        avisou = true;
      },
    });

    const res = await app.inject({ method: "POST", url: "/tracks/import", headers: auth });

    expect(res.json()).toEqual({ moved: 1, skipped: 0, titles: ["01 - Ressuscita-me.mp3"] });
    expect(avisou).toBe(true);
    expect(await readdir(join(library, "_avulsas", "Aline Barros"))).toEqual(["01 - Ressuscita-me.mp3"]);
  });

  it("import que não move nada não acorda a varredura do Navidrome", async () => {
    let avisou = false;
    const app = buildServer({
      lidarr: fakeLidarr(),
      slskd: fakeSlskd(),
      token,
      ...semEspera,
      downloadsRoot: "/nao-existe-som-teste",
      notifyNavidrome: async () => {
        avisou = true;
      },
    });

    const res = await app.inject({ method: "POST", url: "/tracks/import", headers: auth });

    expect(res.json()).toEqual({ moved: 0, skipped: 0, titles: [] });
    expect(avisou).toBe(false);
  });
});

describe("viewDownload", () => {
  it("marca sucesso e falha por estado composto do slskd", () => {
    expect(viewDownload({ filename: "p\\01 - A.mp3", state: "Completed, Succeeded" }).done).toBe(true);
    expect(viewDownload({ state: "Completed, Errored" }).failed).toBe(true);
    expect(viewDownload({ state: "Completed, Cancelled" }).failed).toBe(true);
    expect(viewDownload({ state: "InProgress" }).failed).toBe(false);
    expect(viewDownload({ state: "InProgress" }).done).toBe(false);
  });

  it("arredonda o progresso e assume zero quando o slskd não manda", () => {
    expect(viewDownload({ state: "InProgress", percentComplete: 42.4 }).percent).toBe(42);
    expect(viewDownload({ state: "Queued" }).percent).toBe(0);
  });
});

describe("hasActiveDownload", () => {
  it("considerar ativo só o que não terminou nem falhou", () => {
    const pronta = viewDownload({ state: "Completed, Succeeded" });
    const falhou = viewDownload({ state: "Completed, Errored" });
    const andando = viewDownload({ state: "InProgress" });

    expect(hasActiveDownload([pronta, falhou])).toBe(false);
    expect(hasActiveDownload([pronta, andando])).toBe(true);
    expect(hasActiveDownload([])).toBe(false);
  });
});
