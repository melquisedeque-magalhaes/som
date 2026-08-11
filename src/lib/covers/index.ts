/**
 * Capa de um álbum que ainda NÃO está na biblioteca.
 *
 * O Navidrome só serve capa do que já existe em disco, mas o pedido e o
 * resultado de catálogo têm o MBID do release-group — e o Cover Art Archive
 * serve capa por MBID, público e sem chave.
 */
export function coverArtUrl(albumMbid: string, size: 250 | 500 = 250): string | null {
  if (!albumMbid) return null;
  return `https://coverartarchive.org/release-group/${encodeURIComponent(albumMbid)}/front-${size}`;
}
