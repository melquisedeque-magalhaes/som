import Fastify, { type FastifyInstance } from "fastify";
import { mapRequestStatus } from "./status.js";
import { buildAddAlbumPayload, type LidarrClient } from "./lidarr.js";
import { deleteFromLibrary, rescueDownload } from "./rescue.js";
import { importSingles } from "./singles.js";
import { pickCorrection, suggestTracks, type Suggestion } from "./suggest.js";
import {
  buildSearchTerm,
  buildVariants,
  decodeCandidateId,
  findFile,
  readTrackSearch,
  titleOf,
  type SlskdClient,
} from "./slskd.js";

export type Deps = {
  lidarr: LidarrClient;
  /** Ausente desliga só as rotas de faixa; o resto do gateway segue de pé. */
  slskd?: SlskdClient;
  token: string;
  /** Injetável para o teste não esperar de verdade. */
  sleep?: (ms: number) => Promise<void>;
  /** Injetável para o teste controlar o TTL do cache. */
  now?: () => number;
  /** Raiz da biblioteca; o teste aponta para um diretório temporário. */
  libraryRoot?: string;
  /** Raiz de download do slskd; o teste aponta para um diretório temporário. */
  downloadsRoot?: string;
  /** Avisa o Navidrome depois de mover arquivo para a biblioteca. */
  notifyNavidrome?: () => Promise<void>;
  /** Sugestão de título; injetável para o teste não bater no catálogo externo. */
  suggest?: (term: string) => Promise<Suggestion[]>;
};

// O POST precisa responder rápido: o BFF na Vercel desiste em 25s e o usuário
// fica olhando um botão girando. As tentativas síncronas cobrem o caso normal;
// o resto continua em segundo plano, e quem mostra a verdade é GET /requests.
const MONITOR_ATTEMPTS_SYNC = 3;
const MONITOR_ATTEMPTS_BACKGROUND = 12;
const MONITOR_DELAY_MS = 1500;
const REJECTIONS_TTL_MS = 5 * 60 * 1000;

/**
 * Cache das rejeições por álbum.
 *
 * Consultar `/release` dispara busca real no indexer e leva 10-20s por álbum.
 * A Home do app faz polling a cada 15s, então sem cache cada usuário parado
 * na tela viraria um martelo contra o Soulseek — e a UI ficaria travada
 * esperando o indexer responder.
 */
const rejectionsCache = new Map<number, { at: number; rejections: string[] }>();

export function clearRejectionsCache(): void {
  rejectionsCache.clear();
}

/**
 * Marcar o álbum como monitorado UMA vez não basta.
 *
 * O Lidarr adiciona o artista e dispara `RefreshArtist` de forma assíncrona;
 * quando esse refresh termina, ele aplica a política do artista
 * (`monitor: none`, que existe para não arrastar a discografia) e **desfaz** o
 * monitor do álbum pedido. Sem reaplicar até confirmar, o pedido nasce
 * desmonitorado e o Lidarr nunca busca nada — a fila fica vazia e parece que
 * o pedido sumiu.
 */
async function ensureMonitored(deps: Deps, albumId: number, attempts: number): Promise<boolean> {
  const wait = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const album = (await deps.lidarr.album(albumId)) as
      | { monitored?: boolean; artistId?: number; artist?: { id?: number; monitored?: boolean } }
      | null;

    // O artista vem PRIMEIRO: com o artista desmonitorado, o Lidarr desfaz o
    // monitoramento do álbum no refresh e nunca busca nada. Os dois PUTs
    // respondem 202 (async), por isso a leitura de confirmação vem depois de
    // uma espera, não na mesma hora.
    const artistId = album?.artistId ?? album?.artist?.id;
    if (artistId && album?.artist?.monitored === false) {
      await deps.lidarr.monitorArtist(artistId);
    }
    if (!album?.monitored) {
      await deps.lidarr.monitor([albumId]);
    }
    await wait(MONITOR_DELAY_MS);

    const confirmed = (await deps.lidarr.album(albumId)) as
      | { monitored?: boolean; artist?: { monitored?: boolean } }
      | null;
    if (confirmed?.monitored && confirmed.artist?.monitored !== false) return true;
  }
  return false;
}

export type DownloadView = {
  title: string;
  state: string;
  percent: number;
  done: boolean;
  failed: boolean;
};

/** `"Completed, Succeeded"` / `"Completed, Errored"` / `"InProgress"`. */
export function viewDownload(file: {
  filename?: string;
  state?: string;
  percentComplete?: number;
}): DownloadView {
  const state = file.state ?? "";
  return {
    title: titleOf(file.filename ?? ""),
    state,
    percent: Math.round(file.percentComplete ?? 0),
    done: state.includes("Succeeded"),
    // Cancelado conta como falha para a tela: em nenhum dos dois casos a faixa
    // vai chegar, e um item eternamente "baixando" é pior que um erro visível.
    failed: state.includes("Errored") || state.includes("Cancelled") || state.includes("TimedOut"),
  };
}

export function hasActiveDownload(views: DownloadView[]): boolean {
  return views.some((view) => !view.done && !view.failed);
}

/**
 * Faixas pedidas por ESTE gateway.
 *
 * O slskd é compartilhado com o Lidarr, e a lista de downloads dele traz tudo:
 * na primeira medição havia um item do Lidarr parado em `Queued, Remotely`
 * desde a véspera. Sem separar, a tela mostraria download alheio e — pior — a
 * varredura automática ficaria esperando para sempre por uma fila que não é
 * dela. Perder isto num reinício custa só o import automático; `POST
 * /tracks/import` continua fazendo o mesmo trabalho a qualquer momento.
 */
const ourDownloads = new Set<string>();

/**
 * O que o usuário digitou, por busca — só para ordenar o resultado.
 *
 * Some num reinício e o ranking cai no termo enxuto que foi ao Soulseek: pior
 * ordem, nunca resultado errado. Limitado para o mapa não crescer sozinho num
 * processo que fica meses de pé.
 */
const userQueries = new Map<string, { query: string; ids: string[] }>();
const MAX_REMEMBERED = 200;

function rememberQuery(searchId: string, query: string, ids: string[]): void {
  if (userQueries.size >= MAX_REMEMBERED) {
    const maisAntiga = userQueries.keys().next().value;
    if (maisAntiga) userQueries.delete(maisAntiga);
  }
  userQueries.set(searchId, { query, ids });
}

export function clearTrackedDownloads(): void {
  ourDownloads.clear();
  userQueries.clear();
}

async function listDownloads(deps: Deps): Promise<DownloadView[]> {
  const users = (await deps.slskd?.downloads()) ?? [];
  return users.flatMap((user) =>
    ((user as { directories?: { files?: any[] }[] }).directories ?? []).flatMap((directory) =>
      (directory.files ?? [])
        .filter((file) => !file.removed && ourDownloads.has(file.filename))
        .map(viewDownload)
    )
  );
}

// Espera o slskd terminar e só então move para a biblioteca. O limite existe
// para um par lento não deixar um laço vivo para sempre dentro do gateway.
const IMPORT_ATTEMPTS = 40;
const IMPORT_DELAY_MS = 5000;

async function importWhenDone(deps: Deps): Promise<void> {
  const wait = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; attempt < IMPORT_ATTEMPTS; attempt += 1) {
    await wait(IMPORT_DELAY_MS);
    if (hasActiveDownload(await listDownloads(deps))) continue;

    const result = await importSingles({
      downloadsRoot: deps.downloadsRoot ?? "/data/.downloads-music",
      libraryRoot: deps.libraryRoot ?? "/data/musicas",
    });
    if (result.moved > 0) await deps.notifyNavidrome?.();
    return;
  }
}

/**
 * Porta única para o Lidarr.
 *
 * Não é proxy: só as quatro rotas do contrato existem, qualquer outro path
 * responde 404. Um token vazado consegue pedir música e nada mais.
 */
export function buildServer(deps: Deps): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get("/health", async () => ({ ok: true }));

  app.addHook("preHandler", async (request, reply) => {
    if (request.url.startsWith("/health")) return;
    if (request.headers.authorization !== `Bearer ${deps.token}`) {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/catalog", async (request, reply) => {
    const { q } = request.query as { q?: string };
    if (!q) return reply.code(400).send({ error: "q obrigatorio" });

    const raw = (await deps.lidarr.search(q)) as any[];
    const albums = raw
      .filter((entry) => entry.album)
      .map((entry) => ({
        mbid: entry.album.foreignAlbumId,
        artistMbid: entry.album.artist?.foreignArtistId ?? null,
        title: entry.album.title,
        artist: entry.album.artist?.artistName ?? "",
        year: entry.album.releaseDate ? Number(entry.album.releaseDate.slice(0, 4)) : null,
      }));
    return { albums };
  });

  app.get("/requests", async () => {
    const [albums, queue] = await Promise.all([deps.lidarr.albums(), deps.lidarr.queue()]);
    const monitored = albums.filter((album) => album.monitored);

    const requests = [];
    for (const album of monitored) {
      const have = album.statistics?.trackFileCount ?? 0;
      const total = album.statistics?.totalTrackCount ?? 0;
      const complete = total > 0 && have >= total;

      // Consultar releases é caro (bate no indexer); só vale quando o álbum
      // ainda não chegou e pode haver rejeição para explicar.
      let rejections: string[] = [];
      const cached = rejectionsCache.get(album.id);
      const now = deps.now?.() ?? Date.now();
      if (!complete && cached && now - cached.at < REJECTIONS_TTL_MS) {
        rejections = cached.rejections;
      } else if (!complete) {
        const releases = (await deps.lidarr.releases(album.id)) as any[];
        // Se ALGUMA release foi aprovada, o Lidarr vai baixar — as rejeições
        // das outras são ruído e não podem virar "falhou" na tela.
        const anyApproved = releases.some((release) => release.approved);
        rejections = anyApproved
          ? []
          : releases
              .flatMap((release) => release.rejections ?? [])
              .map((rejection: unknown) =>
                typeof rejection === "string" ? rejection : ((rejection as { reason?: string }).reason ?? "")
              )
              .filter((reason: string) => reason.length > 0);
        rejectionsCache.set(album.id, { at: now, rejections });
      }

      requests.push(mapRequestStatus({ album, queue: queue.records ?? [], rejections }));
    }
    return { requests };
  });

  // Busca interativa: o casamento automático do plugin procura o título
  // canônico do MusicBrainz e não acha as pastas do Soulseek, que têm nome
  // livre. Aqui o usuário vê o que existe de verdade e escolhe.
  app.get("/releases", async (request, reply) => {
    const albumId = Number((request.query as { albumId?: string }).albumId);
    if (!albumId) return reply.code(400).send({ error: "albumId obrigatorio" });

    const releases = (await deps.lidarr.releases(albumId)) as any[];
    return {
      releases: releases.map((release) => ({
        guid: release.guid,
        title: release.title,
        sizeMb: Math.round((release.size ?? 0) / 1048576),
        quality: release.quality?.quality?.name ?? "desconhecida",
        approved: Boolean(release.approved),
        rejection:
          (release.rejections ?? [])
            .map((r: unknown) => (typeof r === "string" ? r : ((r as { reason?: string }).reason ?? "")))
            .find((r: string) => r.length > 0) ?? null,
      })),
    };
  });

  /**
   * "Importar assim mesmo": o Lidarr exige 80% de confiança no casamento com o
   * MusicBrainz e as pastas do Soulseek dão 50-60% (acústico, ao vivo, faixas
   * trocadas). O áudio está íntegro, só a identificação falha — então o arquivo
   * vira biblioteca do jeito que veio e o Navidrome indexa pelas tags.
   */
  app.post("/rescue", async (request, reply) => {
    const body = request.body as { albumId?: number };
    if (!body?.albumId) return reply.code(400).send({ error: "albumId obrigatorio" });

    const album = (await deps.lidarr.album(body.albumId)) as {
      title?: string;
      artist?: { artistName?: string };
    } | null;
    if (!album?.title) return reply.code(404).send({ error: "album nao encontrado" });

    const queue = await deps.lidarr.queue();
    const item = (queue.records ?? []).find((record: any) => record.albumId === body.albumId);

    // Sem item na fila ainda faz sentido continuar: o significado de /rescue é
    // "eu resolvi este álbum por fora, pare de persegui-lo". Um resgate já
    // feito cai aqui e precisa apenas desmonitorar.
    const result = await rescueDownload({
      downloadPath: item?.outputPath ?? "",
      artist: album.artist?.artistName ?? "Desconhecido",
      album: album.title,
      libraryRoot: deps.libraryRoot ?? "/data/musicas",
    });

    // Sem tirar da fila, o Lidarr segue anunciando "importando" para sempre e
    // a tela mente sobre um pedido que já terminou.
    if (typeof item?.id === "number") {
      await deps.lidarr.removeFromQueue(item.id).catch(() => undefined);
    }


    // Depois do resgate o Lidarr não tem mais nada a fazer com este álbum: ele
    // nunca vai reconhecer os arquivos (foi por isso que recusou importar). Se
    // continuar monitorado, o pedido fica "procurando fonte" para sempre e a
    // tela mente sobre música que já está tocando.
    await deps.lidarr.unmonitor([body.albumId]).catch(() => undefined);

    // O Navidrome não vê arquivo novo sozinho: a biblioteca é NFS e o inotify
    // não dispara. Sem este aviso a faixa só apareceria na varredura de 1h.
    if (result.moved > 0) await deps.notifyNavidrome?.();

    return result;
  });

  /**
   * Busca FAIXA — o que o Lidarr não sabe fazer.
   *
   * O catálogo do Lidarr é MusicBrainz: artista e álbum. Uma música específica
   * não existe como coisa pedível lá, então quem responde aqui é o Soulseek,
   * que busca por nome de arquivo em quem está online.
   */
  app.post("/tracks/search", async (request, reply) => {
    const { q } = (request.body as { q?: string }) ?? {};
    if (!q) return reply.code(400).send({ error: "q obrigatorio" });
    if (!deps.slskd) return reply.code(503).send({ error: "busca de faixa indisponivel" });

    // Corrige o nome ANTES de buscar. O Soulseek compara texto literal contra
    // nome de arquivo: com o nome errado nenhum ranking salva, e foi assim que
    // "Juliane" nunca achou a faixa da "Julliany Souza". Quem tolera erro é o
    // MusicBrainz, então a sugestão dele — quando cobre o que foi digitado —
    // vira o termo da busca.
    const sugerir = deps.suggest ?? ((termo: string) => suggestTracks(termo, { now: deps.now }));
    // Falha do MusicBrainz não pode impedir a busca: sem correção, busca o que
    // foi digitado.
    const sugestoes = await sugerir(q).catch(() => [] as Suggestion[]);
    const correcao = pickCorrection(q, sugestoes);
    // Artista + título: o nome do arquivo no Soulseek costuma trazer os dois
    // (`julliany_souza-ah_jesus__coracao_igual_ao_teu`), e o artista é o que
    // separa a faixa certa de uma homônima.
    const base = correcao ? `${correcao.artist} ${correcao.title}` : q;
    const termo = buildSearchTerm(base);
    // Duas buscas quando o termo tem acento: o Soulseek compara literal, então
    // "andré" e "andre" acham conjuntos diferentes de arquivo. O usuário digita
    // como fala e recebe a união das duas.
    // Uma busca do usuário vira várias no Soulseek — ver `buildVariants`. As
    // POSTs vão UMA DEPOIS DA OUTRA: duas no mesmo instante levam **429** do
    // slskd (medido em 11/08/2026: paralelo → 429 numa das duas; em sequência →
    // 200 nas duas). Ele limita requisição simultânea, não busca concorrente —
    // havia 357 buscas abertas no momento do teste.
    const variacoes = buildVariants({ raw: q, title: correcao?.title, artist: correcao?.artist });
    const ids: string[] = [];
    for (const variacao of variacoes) {
      // Best-effort: variação que falha não derruba a busca. Só a primeira é
      // obrigatória — sem ela não há o que a tela acompanhar.
      const id = ids.length === 0
        ? await deps.slskd.startSearch(variacao)
        : await deps.slskd.startSearch(variacao).catch(() => undefined);
      if (id) ids.push(id);
    }
    // Ordena pelo título corrigido MAIS o que foi digitado: a busca perde
    // palavras de propósito, o ranking não deve perder.
    rememberQuery(ids[0], `${base} ${q}`, ids);
    return { searchId: ids[0], term: variacoes[0], corrected: correcao, variants: variacoes };
  });

  /**
   * Sugere título de música enquanto o usuário digita.
   *
   * Não toca no Soulseek nem no Lidarr: quem conhece nome de música é o
   * MusicBrainz. Serve para o usuário não ter de adivinhar as palavras exatas
   * que existem no nome do arquivo.
   */
  app.get("/suggest", async (request, reply) => {
    const { q } = request.query as { q?: string };
    if (!q) return reply.code(400).send({ error: "q obrigatorio" });

    const sugerir = deps.suggest ?? ((termo: string) => suggestTracks(termo, { now: deps.now }));
    return { suggestions: await sugerir(q) };
  });

  app.get("/tracks/search/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!deps.slskd) return reply.code(503).send({ error: "busca de faixa indisponivel" });

    const guardada = userQueries.get(id);
    // Sem registro (reinício do gateway), lê só a busca que a tela conhece.
    return readTrackSearch(deps.slskd, guardada?.ids ?? [id], guardada?.query);
  });

  app.post("/tracks/download", async (request, reply) => {
    const body = request.body as { id?: string; searchId?: string };
    if (!body?.id || !body?.searchId) {
      return reply.code(400).send({ error: "id e searchId obrigatorios" });
    }
    if (!deps.slskd) return reply.code(503).send({ error: "busca de faixa indisponivel" });

    const alvo = decodeCandidateId(body.id);
    if (!alvo) return reply.code(400).send({ error: "id invalido" });

    // Procura em TODAS as variações da busca, não só na principal: com o
    // fan-out a faixa exibida pode ter vindo de qualquer uma delas, e olhar só
    // o `searchId` que a tela conhece fazia o download responder 404 para
    // metade dos resultados.
    const guardada = userQueries.get(body.searchId);
    const ids = guardada?.ids ?? [body.searchId];
    const respostas = (
      await Promise.all(ids.map((cada) => deps.slskd!.responses(cada).catch(() => [])))
    ).flat();

    // O tamanho vem da resposta da busca, nunca do cliente: com tamanho
    // diferente do arquivo real o Soulseek aborta a transferência em 0%.
    const arquivo = findFile(respostas, alvo.username, alvo.filename);
    if (!arquivo) return reply.code(404).send({ error: "faixa nao esta mais na busca" });

    await deps.slskd.enqueue(alvo.username, [arquivo]);
    ourDownloads.add(arquivo.filename);

    // O import roda em segundo plano porque o download leva de segundos a
    // minutos e o POST tem de responder agora. Perder essa varredura não perde
    // o arquivo: POST /tracks/import repete a mesma coisa a qualquer momento.
    void importWhenDone(deps).catch(() => undefined);

    return { queued: alvo.filename };
  });

  app.get("/tracks/downloads", async (_request, reply) => {
    if (!deps.slskd) return reply.code(503).send({ error: "busca de faixa indisponivel" });
    return { downloads: await listDownloads(deps) };
  });

  app.post("/tracks/import", async () => {
    const result = await importSingles({
      downloadsRoot: deps.downloadsRoot ?? "/data/.downloads-music",
      libraryRoot: deps.libraryRoot ?? "/data/musicas",
    });
    if (result.moved > 0) await deps.notifyNavidrome?.();
    return result;
  });

  /**
   * Apaga da biblioteca. Aceita `path` repetido para apagar um álbum inteiro.
   *
   * Apagar álbum pelo caminho da PASTA não funciona: o caminho que o Navidrome
   * reporta é virtual (montado das tags), e a pasta real pode ter outro nome —
   * `Gabriela Rocha/As melhores mzsicas 2019` nas tags é
   * `_avulsas/As Melhores Músicas Gospel 2` em disco. O fallback só sabe achar
   * ARQUIVO pelo nome, então a pasta virtual dava `deleted: 0` em silêncio. Por
   * isso quem apaga álbum manda a lista de faixas, não a pasta.
   */
  app.delete("/library", async (request, reply) => {
    const { path } = (request.query as { path?: string | string[] }) ?? {};
    const caminhos = (Array.isArray(path) ? path : [path]).filter(
      (cada): cada is string => typeof cada === "string" && cada.length > 0
    );
    if (caminhos.length === 0) return reply.code(400).send({ error: "path obrigatorio" });

    try {
      let deleted = 0;
      for (const caminho of caminhos) {
        const parcial = await deleteFromLibrary({
          relativePath: caminho,
          libraryRoot: deps.libraryRoot ?? "/data/musicas",
        });
        deleted += parcial.deleted;
      }
      // Avisa uma vez só: uma varredura por faixa apagada seria martelo.
      if (deleted > 0) await deps.notifyNavidrome?.();
      return { deleted, requested: caminhos.length };
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "falha ao apagar" });
    }
  });

  app.post("/releases/grab", async (request, reply) => {
    const body = request.body as { albumId?: number; guid?: string };
    if (!body?.albumId || !body?.guid) {
      return reply.code(400).send({ error: "albumId e guid obrigatorios" });
    }
    const releases = (await deps.lidarr.releases(body.albumId)) as any[];
    const chosen = releases.find((release) => release.guid === body.guid);
    if (!chosen) return reply.code(404).send({ error: "release nao encontrada" });

    await deps.lidarr.grabRelease(chosen);
    return { grabbed: body.guid };
  });

  app.post("/requests", async (request, reply) => {
    const body = request.body as { albumMbid?: string; artistMbid?: string | null; title?: string };
    if (!body?.albumMbid) return reply.code(400).send({ error: "albumMbid obrigatorio" });

    // O álbum pode já existir: o artista entra com a discografia inteira, e
    // um pedido anterior do mesmo álbum também o deixa cadastrado. Criar de
    // novo devolve 400 do Lidarr, então reaproveita quem já está lá.
    const existing = (await deps.lidarr.albums()).find(
      (album) => album.foreignAlbumId === body.albumMbid
    ) as { id: number } | undefined;

    const created =
      existing ??
      (await deps.lidarr.addAlbum(
        buildAddAlbumPayload({
          albumMbid: body.albumMbid,
          artistMbid: body.artistMbid ?? null,
          title: body.title ?? "",
        })
      ));

    const monitored = await ensureMonitored(deps, created.id, MONITOR_ATTEMPTS_SYNC);
    if (monitored) {
      await deps.lidarr.command("AlbumSearch", { albumIds: [created.id] });
      return { id: String(created.id), monitoring: "confirmed" as const };
    }

    // Não confirmou em poucos segundos: segue tentando fora do request para o
    // usuário não esperar, e dispara a busca quando pegar.
    void (async () => {
      const ok = await ensureMonitored(deps, created.id, MONITOR_ATTEMPTS_BACKGROUND);
      if (ok) await deps.lidarr.command("AlbumSearch", { albumIds: [created.id] });
    })().catch(() => undefined);

    return { id: String(created.id), monitoring: "pending" as const };
  });

  app.delete("/requests/:id", async (request) => {
    const { id } = request.params as { id: string };
    await deps.lidarr.monitor([]);
    return { cancelled: id };
  });

  return app;
}
