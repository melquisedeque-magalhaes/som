import { describe, expect, it } from "vitest";
import { nextIndex, prevIndex } from "../queue";
import type { Track } from "@/lib/subsonic/types";

const track = (id: string): Track => ({
  id,
  title: id,
  artist: "a",
  albumId: "al",
  trackNo: 1,
  durationSec: 10,
  streamUrl: "u",
  coverUrl: "c",
  path: null,
});
const three = [track("1"), track("2"), track("3")];

describe("nextIndex", () => {
  it("avança uma posição no meio da fila", () => {
    expect(nextIndex({ tracks: three, index: 0, shuffle: false, repeat: "off" })).toBe(1);
  });

  it("na última faixa com repeat off termina a fila", () => {
    expect(nextIndex({ tracks: three, index: 2, shuffle: false, repeat: "off" })).toBe(null);
  });

  it("na última faixa com repeat all volta para a primeira", () => {
    expect(nextIndex({ tracks: three, index: 2, shuffle: false, repeat: "all" })).toBe(0);
  });

  it("repeat one fica na mesma faixa", () => {
    expect(nextIndex({ tracks: three, index: 1, shuffle: false, repeat: "one" })).toBe(1);
  });

  it("fila vazia devolve null e não quebra", () => {
    expect(nextIndex({ tracks: [], index: 0, shuffle: false, repeat: "all" })).toBe(null);
  });

  it("fila de uma faixa com repeat off termina", () => {
    expect(nextIndex({ tracks: [track("1")], index: 0, shuffle: false, repeat: "off" })).toBe(null);
  });

  it("shuffle nunca devolve a faixa atual quando há outras", () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      expect(nextIndex({ tracks: three, index: 1, shuffle: true, repeat: "off" })).not.toBe(1);
    }
  });

  it("shuffle escolhe dentro dos limites da fila", () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const target = nextIndex({ tracks: three, index: 0, shuffle: true, repeat: "off" });
      expect(target).not.toBe(null);
      expect(target).toBeGreaterThanOrEqual(0);
      expect(target).toBeLessThan(3);
    }
  });

  it("shuffle com uma faixa só devolve ela mesma", () => {
    expect(nextIndex({ tracks: [track("1")], index: 0, shuffle: true, repeat: "all" })).toBe(0);
  });

  it("repeat one tem precedência sobre shuffle", () => {
    expect(nextIndex({ tracks: three, index: 2, shuffle: true, repeat: "one" })).toBe(2);
  });
});

describe("prevIndex", () => {
  it("volta uma posição", () => {
    expect(prevIndex({ tracks: three, index: 2, shuffle: false, repeat: "off" })).toBe(1);
  });

  it("na primeira faixa fica na primeira", () => {
    expect(prevIndex({ tracks: three, index: 0, shuffle: false, repeat: "off" })).toBe(0);
  });
});
