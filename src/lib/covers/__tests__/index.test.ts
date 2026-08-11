import { describe, expect, it } from "vitest";
import { coverArtUrl } from "../index";

describe("coverArtUrl", () => {
  it("monta a URL do Cover Art Archive pelo MBID", () => {
    expect(coverArtUrl("e973aa88-8aa9-312e-af31-8951b7e9bd95")).toBe(
      "https://coverartarchive.org/release-group/e973aa88-8aa9-312e-af31-8951b7e9bd95/front-250"
    );
  });

  it("aceita tamanho 500", () => {
    expect(coverArtUrl("abc", 500)).toBe("https://coverartarchive.org/release-group/abc/front-500");
  });

  it("mbid vazio devolve null em vez de URL quebrada", () => {
    expect(coverArtUrl("")).toBe(null);
  });

  it("escapa mbid com caractere estranho", () => {
    expect(coverArtUrl("a b/c")).toContain("a%20b%2Fc");
  });
});
