import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { importSingles, SINGLES_DIR } from "../src/singles";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "som-singles-"));
  const downloads = join(root, "downloads");
  const library = join(root, "musicas");
  await mkdir(downloads, { recursive: true });
  await mkdir(library, { recursive: true });
  return { downloads, library };
}

async function planta(dir: string, arquivo: string, conteudo = "audio"): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, arquivo), conteudo);
}

describe("importSingles", () => {
  it("move a faixa baixada para a pasta de avulsas mantendo o nome do arquivo", async () => {
    const { downloads, library } = await fixture();
    const origem = join(downloads, "vizinho", "Aline Barros - 20 Anos");
    await planta(origem, "05 - O Poder do Teu Amor.flac", "musica");

    const resultado = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(resultado.moved).toBe(1);
    expect(resultado.skipped).toBe(0);
    expect(resultado.titles).toEqual(["05 - O Poder do Teu Amor.flac"]);
    const destino = join(library, SINGLES_DIR, "Aline Barros - 20 Anos");
    expect(await readdir(destino)).toEqual(["05 - O Poder do Teu Amor.flac"]);
    expect(await readFile(join(destino, "05 - O Poder do Teu Amor.flac"), "utf8")).toBe("musica");
  });

  it("não toca em .incomplete — de lá sairia áudio truncado", async () => {
    const { downloads, library } = await fixture();
    await planta(join(downloads, ".incomplete", "vizinho", "pasta"), "meio-baixada.mp3");

    const resultado = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(resultado.moved).toBe(0);
    expect(await readdir(join(downloads, ".incomplete", "vizinho", "pasta"))).toEqual(["meio-baixada.mp3"]);
  });

  it("não toca na pasta do Lidarr — mover de lá trava o pedido do álbum", async () => {
    const { downloads, library } = await fixture();
    const doLidarr = join(downloads, "lidarr", "1_abc", "Diante do Trono");
    await planta(doLidarr, "01 - Faixa.mp3");

    const resultado = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(resultado.moved).toBe(0);
    expect(await readdir(doLidarr)).toEqual(["01 - Faixa.mp3"]);
  });

  it("ignora capa e log, movendo só áudio", async () => {
    const { downloads, library } = await fixture();
    const origem = join(downloads, "vizinho", "album");
    await planta(origem, "01 - Faixa.mp3");
    await planta(origem, "folder.jpg");

    const resultado = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(resultado.moved).toBe(1);
    expect(await readdir(join(library, SINGLES_DIR, "album"))).toEqual(["01 - Faixa.mp3"]);
  });

  it("rodar duas vezes não duplica nem falha", async () => {
    const { downloads, library } = await fixture();
    await planta(join(downloads, "vizinho", "album"), "01 - Faixa.mp3");

    const primeira = await importSingles({ downloadsRoot: downloads, libraryRoot: library });
    const segunda = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(primeira.moved).toBe(1);
    expect(segunda.moved).toBe(0);
    expect(await readdir(join(library, SINGLES_DIR, "album"))).toEqual(["01 - Faixa.mp3"]);
  });

  it("conta como pulado o arquivo que já existe na biblioteca", async () => {
    const { downloads, library } = await fixture();
    await planta(join(downloads, "vizinho", "album"), "01 - Faixa.mp3", "nova");
    await planta(join(library, SINGLES_DIR, "album"), "01 - Faixa.mp3", "antiga");

    const resultado = await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(resultado.skipped).toBe(1);
    expect(resultado.moved).toBe(0);
    // A que já estava na biblioteca não pode ser sobrescrita pela do download.
    expect(await readFile(join(library, SINGLES_DIR, "album", "01 - Faixa.mp3"), "utf8")).toBe("antiga");
  });

  it("apaga a pasta do usuário que não tem mais áudio", async () => {
    const { downloads, library } = await fixture();
    await planta(join(downloads, "vizinho", "album"), "01 - Faixa.mp3");

    await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(await readdir(downloads)).toEqual([]);
  });

  it("preserva a pasta que ainda tem áudio dentro", async () => {
    const { downloads, library } = await fixture();
    const origem = join(downloads, "vizinho", "album");
    await planta(origem, "01 - Faixa.mp3");
    await planta(join(library, SINGLES_DIR, "album"), "01 - Faixa.mp3", "antiga");

    await importSingles({ downloadsRoot: downloads, libraryRoot: library });

    expect(await readdir(origem)).toEqual(["01 - Faixa.mp3"]);
  });

  it("devolve zero quando a raiz de download não existe", async () => {
    const { library } = await fixture();
    const resultado = await importSingles({
      downloadsRoot: join(library, "nao-existe"),
      libraryRoot: library,
    });
    expect(resultado).toEqual({ moved: 0, skipped: 0, titles: [] });
  });
});
