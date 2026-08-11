import { beforeEach, describe, expect, it } from "vitest";
import { normalizeAlbum, normalizeArtist, normalizeTrack, subsonicAuth } from "../normalize";

beforeEach(() => {
  process.env.NAVIDROME_URL = "https://navidrome.exemplo.com";
  process.env.NAVIDROME_SERVICE_USER = "som-app";
  process.env.NAVIDROME_SERVICE_PASSWORD = "senha-de-servico";
});

const rawAlbum = {
  id: "2p4Ev0oMt05qMfU8HzUPZG",
  name: "Sobrevivendo no inferno",
  artist: "Racionais MC’s",
  artistId: "70xC5YyFYL8AuKepDabZq3",
  year: 1997,
  songCount: 12,
  duration: 4385,
  coverArt: "al-2p4Ev0oMt05qMfU8HzUPZG",
};

describe("normalizeAlbum", () => {
  it("mapeia os campos e monta a URL da capa", () => {
    const album = normalizeAlbum(rawAlbum);
    expect(album.id).toBe("2p4Ev0oMt05qMfU8HzUPZG");
    expect(album.title).toBe("Sobrevivendo no inferno");
    expect(album.artist).toBe("Racionais MC’s");
    expect(album.trackCount).toBe(12);
    expect(album.durationSec).toBe(4385);
    expect(album.coverUrl).toContain("/rest/getCoverArt.view");
    expect(album.coverUrl).toContain("id=al-2p4Ev0oMt05qMfU8HzUPZG");
  });

  it("álbum sem ano vira year null e não zero", () => {
    expect(normalizeAlbum({ ...rawAlbum, year: undefined }).year).toBe(null);
  });

  it("álbum sem capa cai para o id do álbum", () => {
    expect(normalizeAlbum({ ...rawAlbum, coverArt: undefined }).coverUrl).toContain(
      "id=2p4Ev0oMt05qMfU8HzUPZG"
    );
  });

  it("songCount ausente conta zero faixas", () => {
    expect(normalizeAlbum({ ...rawAlbum, songCount: undefined }).trackCount).toBe(0);
  });

  it("artista ausente vira string vazia, não undefined", () => {
    const album = normalizeAlbum({ ...rawAlbum, artist: undefined, artistId: undefined });
    expect(album.artist).toBe("");
    expect(album.artistId).toBe("");
  });
});

const rawSong = {
  id: "tr1",
  title: "Diário de um detento",
  artist: "Racionais MC’s",
  albumId: "al1",
  track: 7,
  duration: 297,
};

describe("normalizeTrack", () => {
  it("monta streamUrl apontando para o Navidrome público", () => {
    const track = normalizeTrack(rawSong);
    expect(track.streamUrl.startsWith("https://navidrome.exemplo.com/rest/stream.view")).toBe(true);
    expect(track.streamUrl).toContain("id=tr1");
    expect(track.durationSec).toBe(297);
    expect(track.trackNo).toBe(7);
  });

  it("faixa sem número de track vira zero", () => {
    expect(normalizeTrack({ ...rawSong, track: undefined }).trackNo).toBe(0);
  });

  it("streamUrl usa token e salt, nunca a senha em texto", () => {
    const track = normalizeTrack(rawSong);
    expect(track.streamUrl.includes("senha-de-servico")).toBe(false);
    expect(track.streamUrl).toContain("t=");
    expect(track.streamUrl).toContain("s=");
    expect(track.streamUrl).not.toContain("p=");
  });
});

describe("normalizeArtist", () => {
  it("mapeia nome e contagem de álbuns", () => {
    const artist = normalizeArtist({ id: "ar1", name: "Djavan", albumCount: 9 });
    expect(artist.name).toBe("Djavan");
    expect(artist.albumCount).toBe(9);
    expect(artist.imageUrl).toBe(null);
  });

  it("albumCount ausente conta zero", () => {
    expect(normalizeArtist({ id: "ar1", name: "Djavan" }).albumCount).toBe(0);
  });
});

describe("subsonicAuth", () => {
  it("gera salt diferente a cada chamada", () => {
    const first = subsonicAuth("som-app", "senha");
    const second = subsonicAuth("som-app", "senha");
    expect(first.s).not.toBe(second.s);
    expect(first.u).toBe("som-app");
  });

  it("token é md5 de senha+salt, 32 hex", () => {
    const auth = subsonicAuth("som-app", "senha");
    expect(auth.t).toMatch(/^[0-9a-f]{32}$/);
  });

  // Com salt fixo o valor é determinístico. Sem este teste, trocar
  // md5(senha + salt) por md5(salt) passa despercebido — o salt aleatório
  // já faz os tokens diferirem, e o teste "senhas diferentes" mente.
  it("com salt fixo, token é exatamente md5(senha + salt)", () => {
    const auth = subsonicAuth("som-app", "senha", "a1b2c3");
    expect(auth.t).toBe("37a12c02aaeb2ace661c8ea74af83f75");
    expect(auth.s).toBe("a1b2c3");
  });

  it("senha diferente com o MESMO salt muda o token", () => {
    const a = subsonicAuth("som-app", "senha-a", "salt-fixo");
    const b = subsonicAuth("som-app", "senha-b", "salt-fixo");
    expect(a.t).not.toBe(b.t);
  });

  it("sem NAVIDROME_URL a montagem de URL falha explicitamente", () => {
    delete process.env.NAVIDROME_URL;
    expect(() => normalizeTrack(rawSong)).toThrow(/NAVIDROME_URL/);
  });

  it("sem credencial de serviço a montagem de URL falha explicitamente", () => {
    delete process.env.NAVIDROME_SERVICE_PASSWORD;
    expect(() => normalizeTrack(rawSong)).toThrow(/servico/);
  });
});
