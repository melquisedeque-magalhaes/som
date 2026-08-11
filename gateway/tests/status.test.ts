import { describe, it, expect } from "vitest";
import { mapRequestStatus } from "../src/status";

const album = {
  id: 1,
  foreignAlbumId: "cf4383c2-30e2-38bd-be61-83bc32fe5f2a",
  title: "Sobrevivendo no inferno",
  monitored: true,
  artist: { artistName: "Racionais MC’s" },
  statistics: { trackFileCount: 0, totalTrackCount: 12 },
};

describe("mapRequestStatus", () => {
  it("sem item na fila é searching com progresso zero", () => {
    const r = mapRequestStatus({ album, queue: [], rejections: [] });
    expect(r.status).toBe("searching");
    expect(r.progress).toBe(0);
    expect(r.detail).toBe("Procurando fonte no Soulseek");
    expect(r.failureReason).toBe(null);
  });

  it("item baixando reporta a fração exata do tamanho", () => {
    const queue = [
      { albumId: 1, size: 1000, sizeleft: 250, status: "downloading", trackedDownloadState: "downloading" },
    ];
    const r = mapRequestStatus({ album, queue, rejections: [] });
    expect(r.status).toBe("downloading");
    expect(r.progress).toBe(0.75);
    expect(r.detail).toBe("Baixando · 0 de 12 faixas");
  });

  it("fila completa mas sem arquivo importado é importing", () => {
    const queue = [
      { albumId: 1, size: 1000, sizeleft: 0, status: "completed", trackedDownloadState: "importPending" },
    ];
    const r = mapRequestStatus({ album, queue, rejections: [] });
    expect(r.status).toBe("importing");
    expect(r.progress).toBe(1);
    expect(r.detail).toBe("Importando para a biblioteca");
  });

  it("todas as faixas com arquivo é done", () => {
    const full = { ...album, statistics: { trackFileCount: 12, totalTrackCount: 12 } };
    const r = mapRequestStatus({ album: full, queue: [], rejections: [] });
    expect(r.status).toBe("done");
    expect(r.progress).toBe(1);
  });

  it("importação parcial continua importing, não done", () => {
    const partial = { ...album, statistics: { trackFileCount: 5, totalTrackCount: 12 } };
    const r = mapRequestStatus({ album: partial, queue: [], rejections: [] });
    expect(r.status).toBe("importing");
    expect(r.detail).toBe("Importando para a biblioteca");
  });

  it("rejeição de protocolo vira failed com o motivo real", () => {
    const r = mapRequestStatus({
      album,
      queue: [],
      rejections: ["SlskdDownloadProtocol is not enabled for this artist"],
    });
    expect(r.status).toBe("failed");
    expect(r.failureReason).toBe("SlskdDownloadProtocol is not enabled for this artist");
    expect(r.detail).toBe("Nenhuma fonte aprovada");
  });

  it("álbum sem statistics não explode e conta zero faixas", () => {
    const noStats = { ...album, statistics: undefined };
    const r = mapRequestStatus({ album: noStats, queue: [], rejections: [] });
    expect(r.status).toBe("searching");
    expect(r.detail).toBe("Procurando fonte no Soulseek");
  });

  it("size zero na fila não divide por zero", () => {
    const queue = [
      { albumId: 1, size: 0, sizeleft: 0, status: "downloading", trackedDownloadState: "downloading" },
    ];
    const r = mapRequestStatus({ album, queue, rejections: [] });
    expect(r.progress).toBe(1);
    expect(r.status).toBe("importing");
  });

  it("item de outro álbum na fila é ignorado", () => {
    const queue = [
      { albumId: 99, size: 1000, sizeleft: 500, status: "downloading", trackedDownloadState: "downloading" },
    ];
    const r = mapRequestStatus({ album, queue, rejections: [] });
    expect(r.status).toBe("searching");
  });

  it("done tem precedência sobre rejeição antiga", () => {
    const full = { ...album, statistics: { trackFileCount: 12, totalTrackCount: 12 } };
    const r = mapRequestStatus({ album: full, queue: [], rejections: ["Wrong album"] });
    expect(r.status).toBe("done");
    expect(r.failureReason).toBe(null);
  });

  it("total zero não vira done por acidente", () => {
    const empty = { ...album, statistics: { trackFileCount: 0, totalTrackCount: 0 } };
    const r = mapRequestStatus({ album: empty, queue: [], rejections: [] });
    expect(r.status).toBe("searching");
  });
});
