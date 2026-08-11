import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { collectAudio, sanitizeSegment } from "./rescue.js";

/**
 * Pasta das faixas soltas dentro da biblioteca.
 *
 * O Navidrome indexa pelas TAGS do arquivo, não pelo caminho, então a faixa
 * aparece no artista e no álbum certos mesmo morando aqui. A pasta existe para
 * o humano: dá para ver o que entrou fora do fluxo do Lidarr e limpar depois.
 */
export const SINGLES_DIR = "_avulsas";

/**
 * Pastas do diretório de download que NÃO podem ser varridas.
 *
 * `.incomplete` tem arquivo pela metade — mover de lá entrega áudio truncado.
 * `lidarr` é a pasta que o plugin usa; mover de lá rouba o download antes de o
 * Lidarr importar e o pedido do álbum fica travado para sempre.
 */
export const SKIP_DIRS = new Set([".incomplete", "lidarr"]);

export type ImportResult = { moved: number; skipped: number; titles: string[] };

/**
 * Traz para a biblioteca as faixas que o slskd terminou de baixar.
 *
 * Varredura em vez de acompanhar cada transferência de propósito: assim um
 * reinício do gateway não perde download nenhum, e chamar duas vezes não
 * duplica nada — o arquivo já movido não está mais na origem.
 */
export async function importSingles(input: {
  downloadsRoot: string;
  libraryRoot: string;
}): Promise<ImportResult> {
  const raiz = resolve(input.downloadsRoot);
  const entradas = await readdir(raiz, { withFileTypes: true }).catch(() => []);

  let moved = 0;
  let skipped = 0;
  const titles: string[] = [];

  for (const entrada of entradas) {
    if (!entrada.isDirectory() || SKIP_DIRS.has(entrada.name)) continue;

    const origem = join(raiz, entrada.name);
    for (const arquivo of await collectAudio(origem).catch(() => [] as string[])) {
      const pasta = sanitizeSegment(basename(dirname(arquivo))) || entrada.name;
      const destinoDir = join(input.libraryRoot, SINGLES_DIR, pasta);
      const destino = join(destinoDir, basename(arquivo));

      if (await stat(destino).catch(() => null)) {
        skipped += 1;
        continue;
      }
      await mkdir(destinoDir, { recursive: true });
      await rename(arquivo, destino);
      moved += 1;
      titles.push(basename(arquivo));
    }

    // Sem áudio restante a pasta do usuário só tem capa e log soltos, e ficaria
    // sendo varrida para sempre. Só apaga quando não sobrou faixa nenhuma —
    // um `rm` incondicional aqui apagaria download que falhou em mover.
    const sobrou = await collectAudio(origem).catch(() => ["algo"]);
    if (sobrou.length === 0) await rm(origem, { recursive: true, force: true });
  }

  return { moved, skipped, titles };
}
