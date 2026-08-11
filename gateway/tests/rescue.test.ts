import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { rescueDownload, sanitizeSegment } from "../src/rescue";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "som-rescue-"));
  const download = join(root, "download", "Fernandinho Acustico");
  const library = join(root, "musicas");
  await mkdir(download, { recursive: true });
  await mkdir(library, { recursive: true });
  return { root, download, library };
}

describe("sanitizeSegment", () => {
  it("remove separadores de caminho para não escapar da biblioteca", () => {
    expect(sanitizeSegment("../../etc")).toBe(".. .. etc");
    expect(sanitizeSegment("AC/DC")).toBe("AC DC");
  });

  it("colapsa espaços e corta tamanho absurdo", () => {
    expect(sanitizeSegment("  a    b  ")).toBe("a b");
    expect(sanitizeSegment("x".repeat(200)).length).toBe(120);
  });
});

describe("rescueDownload", () => {
  it("move só os arquivos de áudio para Artista/Album", async () => {
    const { download, library } = await fixture();
    await writeFile(join(download, "01 - Faz Chover.mp3"), "audio");
    await writeFile(join(download, "02 - Derrama.flac"), "audio");
    await writeFile(join(download, "capa.jpg"), "imagem");

    const result = await rescueDownload({
      downloadPath: download,
      artist: "Fernandinho",
      album: "Fernandinho Acústico",
      libraryRoot: library,
    });

    expect(result.moved).toBe(2);
    const destino = await readdir(join(library, "Fernandinho", "Fernandinho Acústico"));
    expect(destino.sort()).toEqual(["01 - Faz Chover.mp3", "02 - Derrama.flac"]);
    // a imagem fica onde estava
    expect(await readdir(download)).toEqual(["capa.jpg"]);
  });

  it("varre subpastas do download", async () => {
    const { download, library } = await fixture();
    await mkdir(join(download, "CD1"), { recursive: true });
    await writeFile(join(download, "CD1", "01.mp3"), "audio");

    const result = await rescueDownload({
      downloadPath: download,
      artist: "A",
      album: "B",
      libraryRoot: library,
    });
    expect(result.moved).toBe(1);
  });

  it("não sobrescreve arquivo que já existe na biblioteca", async () => {
    const { download, library } = await fixture();
    await writeFile(join(download, "01.mp3"), "novo");
    await mkdir(join(library, "A", "B"), { recursive: true });
    await writeFile(join(library, "A", "B", "01.mp3"), "antigo");

    const result = await rescueDownload({
      downloadPath: download,
      artist: "A",
      album: "B",
      libraryRoot: library,
    });
    expect(result.moved).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("download sem áudio devolve moved 0 sem falhar (idempotente)", async () => {
    const { download, library } = await fixture();
    await writeFile(join(download, "leiame.txt"), "nada");
    const result = await rescueDownload({
      downloadPath: download,
      artist: "A",
      album: "B",
      libraryRoot: library,
    });
    expect(result.moved).toBe(0);
  });

  it("caminho inexistente devolve moved 0 — rodar de novo e seguro", async () => {
    const { library } = await fixture();
    const result = await rescueDownload({
      downloadPath: "/nao/existe",
      artist: "A",
      album: "B",
      libraryRoot: library,
    });
    expect(result.moved).toBe(0);
  });

  it("chamar duas vezes nao duplica nem falha", async () => {
    const { download, library } = await fixture();
    await writeFile(join(download, "01.mp3"), "audio");
    const entrada = { downloadPath: download, artist: "A", album: "B", libraryRoot: library };
    expect((await rescueDownload(entrada)).moved).toBe(1);
    expect((await rescueDownload(entrada)).moved).toBe(0);
  });

  it("aceita caminho de arquivo e resgata a pasta dele", async () => {
    const { download, library } = await fixture();
    await writeFile(join(download, "01.mp3"), "audio");
    const result = await rescueDownload({
      downloadPath: join(download, "01.mp3"),
      artist: "A",
      album: "B",
      libraryRoot: library,
    });
    expect(result.moved).toBe(1);
  });
});

describe("deleteFromLibrary", () => {
  it("apaga a pasta do álbum e conta as faixas", async () => {
    const { library } = await fixture();
    await mkdir(join(library, "Artista", "Album"), { recursive: true });
    await writeFile(join(library, "Artista", "Album", "01.mp3"), "audio");
    await writeFile(join(library, "Artista", "Album", "02.mp3"), "audio");

    const { deleteFromLibrary } = await import("../src/rescue");
    const result = await deleteFromLibrary({ relativePath: "Artista/Album", libraryRoot: library });
    expect(result.deleted).toBe(2);
    expect(await readdir(library)).toEqual([]);
  });

  it("apaga faixa única sem levar o álbum", async () => {
    const { library } = await fixture();
    await mkdir(join(library, "A", "B"), { recursive: true });
    await writeFile(join(library, "A", "B", "01.mp3"), "audio");
    await writeFile(join(library, "A", "B", "02.mp3"), "audio");

    const { deleteFromLibrary } = await import("../src/rescue");
    const result = await deleteFromLibrary({ relativePath: "A/B/01.mp3", libraryRoot: library });
    expect(result.deleted).toBe(1);
    expect(await readdir(join(library, "A", "B"))).toEqual(["02.mp3"]);
  });

  it("recusa caminho que escapa da biblioteca", async () => {
    const { library } = await fixture();
    const { deleteFromLibrary } = await import("../src/rescue");
    await expect(
      deleteFromLibrary({ relativePath: "../../etc/passwd", libraryRoot: library })
    ).rejects.toThrow(/fora da biblioteca/);
  });

  it("recusa apagar a própria raiz", async () => {
    const { library } = await fixture();
    const { deleteFromLibrary } = await import("../src/rescue");
    await expect(deleteFromLibrary({ relativePath: ".", libraryRoot: library })).rejects.toThrow(
      /fora da biblioteca/
    );
  });

  it("caminho inexistente devolve zero sem falhar", async () => {
    const { library } = await fixture();
    const { deleteFromLibrary } = await import("../src/rescue");
    expect((await deleteFromLibrary({ relativePath: "nada/aqui", libraryRoot: library })).deleted).toBe(0);
  });
});

describe("deleteFromLibrary com caminho virtual do Navidrome", () => {
  it("acha o arquivo pelo nome quando a pasta do caminho não existe", async () => {
    const { library } = await fixture();
    await mkdir(join(library, "Aline Barros", "O Poder Do Teu Amor"), { recursive: true });
    await writeFile(join(library, "Aline Barros", "O Poder Do Teu Amor", "05 - O Poder.flac"), "audio");

    const { deleteFromLibrary } = await import("../src/rescue");
    // caminho como o Navidrome reporta: álbum das tags e prefixo de disco
    const result = await deleteFromLibrary({
      relativePath: "Aline Barros/Aline Barros 20 Anos Ao Vivo/01-05 - O Poder.flac",
      libraryRoot: library,
    });
    expect(result.deleted).toBe(1);
  });

  it("nome que não existe em lugar nenhum devolve zero", async () => {
    const { library } = await fixture();
    await mkdir(join(library, "A", "B"), { recursive: true });
    await writeFile(join(library, "A", "B", "01.mp3"), "audio");

    const { deleteFromLibrary } = await import("../src/rescue");
    const result = await deleteFromLibrary({ relativePath: "X/Y/nao-existe.mp3", libraryRoot: library });
    expect(result.deleted).toBe(0);
    expect(await readdir(join(library, "A", "B"))).toEqual(["01.mp3"]);
  });
});

describe("deleteFromLibrary — pasta vazia", () => {
  it("sobe apagando pasta vazia até achar algo, não só um nível", async () => {
    const { mkdir, writeFile, readdir } = await import("node:fs/promises");
    const { mkdtemp } = await import("node:fs/promises");
    const raiz = await mkdtemp(join(tmpdir(), "som-del-"));
    const album = join(raiz, "Artista", "Album");
    await mkdir(album, { recursive: true });
    await writeFile(join(album, "01 - Unica.mp3"), "audio");

    const { deleteFromLibrary } = await import("../src/rescue");
    const resultado = await deleteFromLibrary({
      relativePath: "Artista/Album/01 - Unica.mp3",
      libraryRoot: raiz,
    });

    expect(resultado.deleted).toBe(1);
    // Sem subir, o Navidrome seguiria listando o artista sem música nenhuma.
    expect(await readdir(raiz)).toEqual([]);
  });

  it("para de subir quando a pasta ainda tem coisa", async () => {
    const { mkdir, writeFile, readdir, mkdtemp } = await import("node:fs/promises");
    const raiz = await mkdtemp(join(tmpdir(), "som-del2-"));
    const album = join(raiz, "Artista", "Album");
    await mkdir(album, { recursive: true });
    await writeFile(join(album, "01 - Unica.mp3"), "audio");
    await writeFile(join(raiz, "Artista", "capa.jpg"), "img");

    const { deleteFromLibrary } = await import("../src/rescue");
    await deleteFromLibrary({ relativePath: "Artista/Album/01 - Unica.mp3", libraryRoot: raiz });

    expect(await readdir(join(raiz, "Artista"))).toEqual(["capa.jpg"]);
  });
});
