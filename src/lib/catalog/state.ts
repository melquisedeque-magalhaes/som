export type CatalogAlbum = {
  mbid: string;
  artistMbid: string | null;
  title: string;
  artist: string;
  year: number | null;
  state: "available" | "requested" | "absent";
};

/** Biblioteca vence pedido: se já tenho, não faz sentido mostrar "baixando". */
export function resolveCatalogState(input: {
  mbid: string;
  libraryMbids: Set<string>;
  requestedMbids: Set<string>;
}): CatalogAlbum["state"] {
  if (input.libraryMbids.has(input.mbid)) return "available";
  if (input.requestedMbids.has(input.mbid)) return "requested";
  return "absent";
}
