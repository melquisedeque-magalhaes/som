import { beforeEach, describe, expect, it } from "vitest";
import { normalizePlaylist } from "../normalize";

beforeEach(() => {
  process.env.NAVIDROME_URL = "https://navidrome.exemplo.com";
  process.env.NAVIDROME_SERVICE_USER = "som-app";
  process.env.NAVIDROME_SERVICE_PASSWORD = "senha";
});

describe("normalizePlaylist", () => {
  it("mapeia nome, contagem e duração", () => {
    const p = normalizePlaylist({ id: "pl1", name: "Rap nacional", songCount: 18, duration: 5040 });
    expect(p.name).toBe("Rap nacional");
    expect(p.trackCount).toBe(18);
    expect(p.durationSec).toBe(5040);
  });

  it("monta o mosaico com no máximo 4 capas distintas", () => {
    const p = normalizePlaylist({
      id: "pl1",
      name: "x",
      entry: [
        { id: "1", title: "a", albumId: "al1" },
        { id: "2", title: "b", albumId: "al1" },
        { id: "3", title: "c", albumId: "al2" },
        { id: "4", title: "d", albumId: "al3" },
        { id: "5", title: "e", albumId: "al4" },
        { id: "6", title: "f", albumId: "al5" },
      ],
    });
    expect(p.coverUrls).toHaveLength(4);
    expect(p.coverUrls[0]).toContain("id=al1");
    expect(p.coverUrls[1]).toContain("id=al2");
  });

  it("playlist vazia não gera capa nem quebra", () => {
    const p = normalizePlaylist({ id: "pl1", name: "vazia" });
    expect(p.coverUrls).toEqual([]);
    expect(p.trackCount).toBe(0);
  });

  it("songCount ausente conta pelas entradas", () => {
    const p = normalizePlaylist({ id: "pl1", name: "x", entry: [{ id: "1", title: "a" }] });
    expect(p.trackCount).toBe(1);
  });
});

describe("normalizePlaylist sem faixas na resposta", () => {
  it("cai para o coverArt da própria playlist", () => {
    const p = normalizePlaylist({ id: "pl1", name: "x", songCount: 13, coverArt: "pl-pl1_abc" });
    expect(p.coverUrls).toHaveLength(1);
    expect(p.coverUrls[0]).toContain("id=pl-pl1_abc");
  });

  it("prefere as capas das faixas quando elas existem", () => {
    const p = normalizePlaylist({
      id: "pl1",
      name: "x",
      coverArt: "pl-pl1_abc",
      entry: [{ id: "1", title: "a", albumId: "al1" }],
    });
    expect(p.coverUrls[0]).toContain("id=al1");
  });

  it("sem faixas e sem coverArt fica sem capa, não com URL quebrada", () => {
    const p = normalizePlaylist({ id: "pl1", name: "x" });
    expect(p.coverUrls).toEqual([]);
  });
});
