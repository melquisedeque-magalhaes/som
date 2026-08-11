import { mkdir, readdir, rename, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const AUDIO = new Set([".mp3", ".flac", ".m4a", ".ogg", ".opus", ".wav", ".wma", ".aac"]);

export type RescueResult = { moved: number; target: string; skipped: number };

/**
 * Move para a biblioteca os arquivos que o Lidarr baixou e recusou importar.
 *
 * O Lidarr exige 80% de confiança no casamento com o MusicBrainz, e as pastas
 * do Soulseek dão 50-60% (versão acústica, ao vivo, faixas trocadas). O áudio
 * está íntegro; o que falha é a identificação. Aqui o arquivo vira biblioteca
 * do jeito que veio, e o Navidrome indexa pelas tags do próprio arquivo.
 */
export function sanitizeSegment(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export async function collectAudio(dir: string, found: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectAudio(full, found);
    } else {
      const dot = entry.name.lastIndexOf(".");
      const ext = dot >= 0 ? entry.name.slice(dot).toLowerCase() : "";
      if (AUDIO.has(ext)) found.push(full);
    }
  }
  return found;
}

export async function rescueDownload(input: {
  downloadPath: string;
  artist: string;
  album: string;
  libraryRoot: string;
}): Promise<RescueResult> {
  // Idempotente de propósito: rodar duas vezes não pode falhar. Depois do
  // primeiro resgate o caminho fica vazio ou nem existe, e chamar de novo
  // precisa apenas dizer "nada a fazer" — quem chama ainda quer limpar a fila.
  const info = await stat(input.downloadPath).catch(() => null);
  if (!info) return { moved: 0, target: "", skipped: 0 };

  const sourceDir = info.isDirectory() ? input.downloadPath : dirname(input.downloadPath);
  const files = await collectAudio(sourceDir).catch(() => [] as string[]);
  if (files.length === 0) return { moved: 0, target: "", skipped: 0 };

  const target = join(input.libraryRoot, sanitizeSegment(input.artist), sanitizeSegment(input.album));
  await mkdir(target, { recursive: true });

  let moved = 0;
  let skipped = 0;
  for (const file of files) {
    const destination = join(target, basename(file));
    const exists = await stat(destination).catch(() => null);
    if (exists) {
      skipped += 1;
      continue;
    }
    await rename(file, destination);
    moved += 1;
  }
  return { moved, target, skipped };
}

/**
 * Procura um arquivo pelo nome dentro da biblioteca.
 *
 * Aceita o nome exato e também sem o prefixo de disco que o Navidrome inventa
 * (`01-05 - Faixa.flac` em disco é `05 - Faixa.flac`).
 */
async function findByFilename(raiz: string, procurado: string): Promise<string | null> {
  if (!procurado) return null;
  const alternativas = new Set([procurado, procurado.replace(/^\d{1,2}-/, "")]);
  const arquivos = await collectAudio(raiz).catch(() => [] as string[]);
  for (const arquivo of arquivos) {
    const nome = arquivo.split("/").pop() ?? "";
    if (alternativas.has(nome)) return arquivo;
  }
  return null;
}

/**
 * Apaga faixa ou álbum da biblioteca.
 *
 * O Navidrome monta `/data/musicas` como somente-leitura de propósito, então
 * quem apaga é o gateway. Só aceita caminho DENTRO da raiz da biblioteca —
 * sem isso, um caminho manipulado apagaria qualquer coisa que o container
 * alcança, e ele alcança o NFS inteiro.
 */
export async function deleteFromLibrary(input: {
  relativePath: string;
  libraryRoot: string;
}): Promise<{ deleted: number }> {
  // O `path` que o Navidrome reporta é VIRTUAL: montado a partir das tags
  // (nome do álbum nas tags, número de disco), não do caminho em disco. Um
  // álbum cujas tags dizem "20 Anos Ao Vivo" mora numa pasta chamada "O Poder
  // Do Teu Amor", e apagar pelo caminho virtual não acha nada. Então: tenta o
  // caminho literal e, se não existir, procura pelo nome do arquivo.
  const { rm, readdir: lerDir, stat: statPath } = await import("node:fs/promises");
  const { resolve, join: juntar, dirname: paiDe } = await import("node:path");

  const raiz = resolve(input.libraryRoot);
  const alvo = resolve(juntar(raiz, input.relativePath));

  if (alvo === raiz || !alvo.startsWith(`${raiz}/`)) {
    throw new Error("caminho fora da biblioteca");
  }

  let caminhoFinal = alvo;
  let info = await statPath(alvo).catch(() => null);

  if (!info) {
    const procurado = input.relativePath.split("/").pop() ?? "";
    const encontrado = await findByFilename(raiz, procurado);
    if (!encontrado) return { deleted: 0 };
    caminhoFinal = encontrado;
    info = await statPath(caminhoFinal).catch(() => null);
    if (!info) return { deleted: 0 };
  }

  const arquivos = info.isDirectory() ? (await collectAudio(caminhoFinal)).length : 1;
  await rm(caminhoFinal, { recursive: true, force: true });

  // Sobe apagando pasta vazia: apagar a última faixa deixa a pasta do álbum
  // vazia e, com ela, a do artista. Uma volta só limpava um nível, e o
  // Navidrome seguia listando o artista sem nenhuma música.
  let pai = paiDe(caminhoFinal);
  while (pai.startsWith(`${raiz}/`)) {
    const restante = await lerDir(pai).catch(() => ["algo"]);
    if (restante.length > 0) break;
    await rm(pai, { recursive: true, force: true });
    pai = paiDe(pai);
  }

  return { deleted: arquivos };
}
