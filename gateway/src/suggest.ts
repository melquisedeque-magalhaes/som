/**
 * Sugestão de música enquanto o usuário digita — e correção do nome errado.
 *
 * O Soulseek não sugere nada: casa nome de arquivo e ponto. Quem sabe que a
 * música se chama "AH, JESUS" e que a artista é "Julliany Souza" é um catálogo
 * comercial, e aqui é o **Deezer**.
 *
 * Por que não o MusicBrainz (o catálogo do Lidarr): ele não corrige nome de
 * artista. Medido em 10/08/2026 — `artist:(juliane~2)` devolve **vazio**, e
 * "ha jesus juliane" trazia "Juliane · Carsten Jost". O Deezer devolve
 * "AH, JESUS / CORAÇÃO IGUAL AO TEU · Julliany Souza" em primeiro, e acerta
 * "forte e meu deus eula" → "Forte É o Meu Deus · Eula Cris". Tolerância a
 * erro com sinal de popularidade é o que o MusicBrainz não tem.
 *
 * Sem chave de API. O cache não é otimização: a tela consulta a cada tecla.
 */

import { foldAccents, titleRelevance } from "./slskd.js";

const DEEZER = "https://api.deezer.com/search";
const USER_AGENT = "som-gateway/1.0 (https://som-amber.vercel.app)";
const CACHE_TTL_MS = 10 * 60 * 1000;
const LIMIT = 8;

export type Suggestion = { title: string; artist: string };

type DeezerTrack = { title?: string; artist?: { name?: string } };
export type SuggestPayload = { data?: DeezerTrack[] };

/**
 * Extrai título e artista, sem repetir a mesma música.
 *
 * O MusicBrainz devolve uma gravação por lançamento: a mesma música aparece
 * dez vezes (single, coletânea, ao vivo). Sem juntar, a lista de sugestão
 * mostraria dez linhas iguais e nenhuma alternativa.
 */
export function parseRecordings(payload: SuggestPayload): Suggestion[] {
  const vistos = new Set<string>();
  const sugestoes: Suggestion[] = [];

  for (const faixa of payload.data ?? []) {
    const title = (faixa.title ?? "").trim();
    if (!title) continue;
    const artist = (faixa.artist?.name ?? "").trim();

    const chave = `${title.toLowerCase()}|${artist.toLowerCase()}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    sugestoes.push({ title, artist });
    if (sugestoes.length >= LIMIT) break;
  }
  return sugestoes;
}

/**
 * Escolhe a música que o usuário provavelmente quis dizer.
 *
 * O Soulseek compara texto literal, então nome errado não acha nada por mais
 * esperto que o ranking seja. Quem tolera erro é o MusicBrainz; aqui a
 * sugestão dele vira o termo da busca — mas só quando cobre o que foi digitado
 * (fuzzy), senão um palpite ruim sequestraria uma busca boa.
 *
 * Exige duas palavras casadas quando o usuário digitou duas ou mais: com uma
 * só, "jesus" viraria qualquer música com Jesus no nome.
 */
export function pickCorrection(raw: string, suggestions: Suggestion[]): Suggestion | null {
  const digitadas = foldAccents(raw)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palavra) => palavra.length > 2);
  if (digitadas.length === 0) return null;

  const minimo = digitadas.length >= 2 ? 2 : 1;
  let melhor: { sugestao: Suggestion; casadas: number } | null = null;

  for (const sugestao of suggestions) {
    const casadas = titleRelevance(`${sugestao.title} ${sugestao.artist}`, digitadas.join(" "));
    if (casadas >= minimo && (!melhor || casadas > melhor.casadas)) {
      melhor = { sugestao, casadas };
    }
  }
  return melhor?.sugestao ?? null;
}

const cache = new Map<string, { at: number; suggestions: Suggestion[] }>();

export function clearSuggestCache(): void {
  cache.clear();
}

export type SuggestDeps = {
  fetchJson?: (term: string) => Promise<SuggestPayload>;
  now?: () => number;
};

async function fetchFromDeezer(query: string): Promise<SuggestPayload> {
  const url = `${DEEZER}?limit=25&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`deezer respondeu ${res.status}`);
  return (await res.json()) as SuggestPayload;
}

/**
 * Sugere músicas para o termo digitado.
 *
 * Falha do catálogo devolve lista vazia de propósito: sugestão é conforto, e
 * derrubar a busca de faixa porque um serviço externo piscou seria trocar um
 * recurso que funciona por um que não é essencial.
 */
export async function suggestTracks(term: string, deps: SuggestDeps = {}): Promise<Suggestion[]> {
  const limpo = term.trim();
  if (limpo.length < 3) return [];

  const agora = deps.now?.() ?? Date.now();
  const chave = limpo.toLowerCase();
  const guardado = cache.get(chave);
  if (guardado && agora - guardado.at < CACHE_TTL_MS) return guardado.suggestions;

  const buscar = deps.fetchJson ?? fetchFromDeezer;
  try {
    const suggestions = parseRecordings(await buscar(limpo));
    cache.set(chave, { at: agora, suggestions });
    return suggestions;
  } catch {
    return [];
  }
}
