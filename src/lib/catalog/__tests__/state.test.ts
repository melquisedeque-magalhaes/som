import { describe, expect, it } from "vitest";
import { resolveCatalogState } from "../state";

describe("resolveCatalogState", () => {
  it("álbum que já está na biblioteca é available", () => {
    expect(resolveCatalogState({ mbid: "a", libraryMbids: new Set(["a"]), requestedMbids: new Set() })).toBe("available");
  });

  it("álbum pedido e ainda não importado é requested", () => {
    expect(resolveCatalogState({ mbid: "a", libraryMbids: new Set(), requestedMbids: new Set(["a"]) })).toBe("requested");
  });

  it("álbum desconhecido é absent", () => {
    expect(resolveCatalogState({ mbid: "a", libraryMbids: new Set(["b"]), requestedMbids: new Set(["c"]) })).toBe("absent");
  });

  it("biblioteca tem precedência sobre pedido", () => {
    expect(resolveCatalogState({ mbid: "a", libraryMbids: new Set(["a"]), requestedMbids: new Set(["a"]) })).toBe("available");
  });

  it("conjuntos vazios não quebram", () => {
    expect(resolveCatalogState({ mbid: "a", libraryMbids: new Set(), requestedMbids: new Set() })).toBe("absent");
  });

  it("mbid vazio não casa com nada por acidente", () => {
    expect(resolveCatalogState({ mbid: "", libraryMbids: new Set(["a"]), requestedMbids: new Set(["b"]) })).toBe("absent");
  });
});
