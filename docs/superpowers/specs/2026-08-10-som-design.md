# Som — design

**Data:** 2026-08-10
**O que é:** o "Spotify pessoal" do Melqui — um app onde ele **ouve** a biblioteca do homelab e **pede música nova** na mesma interface.
**Escopo deste spec:** a versão **web**. O app Expo/React Native vem depois, consumindo a mesma API.

## Por que existe

O pipeline de música do homelab ficou pronto em 10/08/2026: Lidarr pede, slskd baixa do Soulseek, Navidrome serve. Funciona, mas o uso é partido em dois: ouvir é no Symfonium ou no Navidrome, e pedir é abrindo o painel do Lidarr. O Som junta as duas metades.

Não existe cliente pronto que faça isso — Symfonium, Amperfy, Feishin e Supersonic são todos só players, e nenhum fala com o Lidarr.

## Decisões e o porquê

| decisão | escolha | motivo |
|---|---|---|
| Forkar o Swing Music? | **não** | backend Python + frontend Vue compilado, rebase eterno com um upstream que acabou de comercializar features, e resolveria só o browser |
| Onde hospedar | **Vercel** | escolha do Melqui: DX de preview por PR e deploy em segundos |
| Como alcançar a LAN | **gateway próprio no CT105** | a API key do Lidarr nunca sai do homelab; o que viaja é um bearer token rotacionável |
| Streaming de áudio | **direto do Navidrome**, fora da Vercel | function é lenta pra áudio, tem limite de duração e cobra banda por faixa tocada |
| Autenticação | **credenciais do Navidrome** + JWT httpOnly | sem banco, sem Clerk, sem tabela de usuários |
| Fronteira do sistema | **BFF normaliza tudo** | o Expo depois consome as mesmas rotas; o cliente nunca fala Subsonic nem Lidarr direto |
| Visual | **escuro Spotify-like, acento `#22D3A8`** | familiar sem ser clone; desenhado no Pencil, 11 telas aprovadas |
| Nome | **Som** | curto, é o que está no logo |

## Stack

Mesma dos outros projetos pessoais do Melqui (padrão do `bolsa-radar`), para não inventar stack nova: **Next 16** (App Router) · **React 19** · **TypeScript** · **TanStack Query** para dados do servidor · **Tailwind + cva/clsx** para estilo · **lucide-react** para ícones · **jose** para o JWT · **Vitest** para testes. Sem Prisma e sem banco: o Som não guarda estado próprio.

O gateway é **Fastify** em Node 22 — mesma escolha do `claude-n8n-proxy`, que já roda no homelab.

## Arquitetura

```
                    ┌─────────── Vercel (Next 16) ───────────┐
Browser / Expo ────▶│  UI  +  BFF (route handlers)           │
      │             └───┬───────────────────────┬───────────┘
      │                 │ biblioteca, busca,    │ catálogo e
      │                 │ playlists, favoritos  │ pedidos
      │                 ▼                       ▼
      │       music.melqui-sodre.com.br   arr.melqui-sodre.com.br
      │            (Navidrome)              (som-gateway)
      │                                          │
      │                                  Lidarr :8686 (rede docker)
      │
      └──── áudio: direto do Navidrome, NÃO passa pela Vercel
```

### Componentes

| componente | onde vive | responsabilidade |
|---|---|---|
| **UI** (Next 16 + React 19) | Vercel | as 11 telas desenhadas; player com `<audio>` + Media Session |
| **BFF** (route handlers) | Vercel | autentica, normaliza dados, assina URLs de stream, esconde credenciais |
| **som-gateway** (Fastify) | CT105, no compose existente | única porta para o Lidarr; 4 rotas, bearer token |
| **Navidrome** | CT105 (já existe) | biblioteca, playlists, favoritos, streaming |
| **Lidarr** | CT105 (já existe) | catálogo MusicBrainz e execução dos pedidos |

O `som-gateway` vive no repositório **`homelab-media-automation`**, não neste: ele é infraestrutura do homelab e usa o `deploy-stack.sh` e o `compose.yaml` que já existem lá. Este repositório contém só a UI e o BFF.

### Contrato do BFF

Toda rota exige o cookie de sessão, exceto o login. Todas devolvem os tipos normalizados abaixo — nunca o formato bruto do Subsonic ou do Lidarr.

```ts
type Album  = { id: string; title: string; artist: string; artistId: string; year: number | null; trackCount: number; coverUrl: string; durationSec: number }
type Track  = { id: string; title: string; artist: string; albumId: string; trackNo: number; durationSec: number; streamUrl: string }
type Artist = { id: string; name: string; albumCount: number; imageUrl: string | null }

type RequestStatus = "searching" | "downloading" | "importing" | "done" | "failed"
type MusicRequest  = {
  id: string; albumMbid: string; title: string; artist: string;
  status: RequestStatus; progress: number;      // 0..1
  detail: string;                               // texto pronto para a UI
  failureReason: string | null                  // preenchido só quando status = "failed"
}

type CatalogAlbum = {
  mbid: string; artistMbid: string | null;
  title: string; artist: string; year: number | null;
  state: "available" | "requested" | "absent"   // já tenho | pedido em andamento | dá pra pedir
}
// Não tem id nem coverUrl: o álbum do catálogo ainda não existe na biblioteca,
// então não há id do Navidrome nem capa para servir.
```

| rota | método | devolve |
|---|---|---|
| `/api/auth/login` | POST | valida no Navidrome, seta cookie httpOnly, `{ user }` |
| `/api/auth/logout` | POST | limpa o cookie |
| `/api/library/albums` | GET | `{ items: Album[], next: string \| null }` — aceita `sort` e `cursor` |
| `/api/library/albums/[id]` | GET | `{ album: Album, tracks: Track[] }` |
| `/api/library/artists` | GET | `{ items: Artist[] }` |
| `/api/library/artists/[id]` | GET | `{ artist: Artist, albums: Album[] }` |
| `/api/library/search` | GET | `{ albums: Album[], artists: Artist[], tracks: Track[] }` |
| `/api/playlists` | GET/POST | lista e cria |
| `/api/playlists/[id]` | GET/PATCH/DELETE | detalhe, renomear, adicionar/remover faixa, apagar |
| `/api/favorites` | GET/PUT/DELETE | favoritos de faixa, álbum e artista |
| `/api/catalog/search` | GET | `{ artists: Artist[], albums: CatalogAlbum[] }` — do Lidarr, com `state` já resolvido |
| `/api/requests` | GET/POST | lista pedidos com status; cria pedido a partir de `{ albumMbid, artistMbid }` |
| `/api/requests/[id]` | DELETE | cancela |

### Contrato do som-gateway

Só 4 rotas, todas exigindo `Authorization: Bearer <SOM_GATEWAY_TOKEN>`. Ele é deliberadamente burro: repassa e normaliza, não decide nada.

| rota | faz |
|---|---|
| `GET /health` | responde `{ ok: true }` sem autenticação, para o healthcheck do compose |
| `GET /catalog?q=` | busca artista/álbum no Lidarr (`/api/v1/search`) |
| `POST /requests` | adiciona o álbum monitorado e dispara `AlbumSearch` |
| `GET /requests` | cruza `/api/v1/album`, `/api/v1/queue` e `/api/v1/history` e devolve `MusicRequest[]` |
| `DELETE /requests/:id` | desmonitora o álbum e remove da fila |

**Rejeita qualquer outra rota com 404** e nunca aceita path arbitrário — não é proxy genérico. Se um dia o token vazar, o dano possível é pedir música, não administrar o Lidarr.

### Autenticação e streaming

1. O Melqui digita as credenciais do **Navidrome**; o BFF valida com `/rest/ping.view`.
2. Validado, o BFF emite um **JWT httpOnly, SameSite=Lax, 30 dias** (biblioteca `jose`), contendo só `sub` (nome de usuário).
3. Para tocar, o BFF devolve `streamUrl` já assinada apontando para `music.melqui-sodre.com.br/rest/stream.view`, usando as credenciais de um **usuário dedicado do Navidrome (`som-app`)** guardadas em env var da Vercel — **nunca as credenciais do Melqui**. Se a URL vazar, revoga-se um usuário de serviço.
4. O Expo depois usa o mesmo `/api/auth/login` e guarda o JWT no SecureStore.

**Por que um usuário de serviço para o stream:** a alternativa seria guardar a senha do usuário na sessão para assinar URLs, e sessão não é lugar de senha.

### Estados de um pedido

O que a UI mostra vem do gateway, que traduz o Lidarr:

| estado | como o gateway detecta | o que a UI mostra |
|---|---|---|
| `searching` | álbum monitorado, sem item na fila | "Procurando fonte no Soulseek" |
| `downloading` | item na fila com tamanho e progresso | "Baixando · N de M faixas" + barra |
| `importing` | fila em `Completed` e ainda sem trackFile | "Importando para a biblioteca" |
| `done` | álbum com faixas na biblioteca | sai da lista de ativos |
| `failed` | history com `grabFailed`/`importFailed`, ou busca sem release aprovado | o motivo real, ex.: "Nenhuma fonte em MP3 320 ou melhor" |

⚠️ **`failed` precisa dizer o porquê.** A lição de 10/08: o Lidarr rejeitava 25 releases em silêncio e a fila vazia parecia "não achou nada". O gateway lê o campo `rejections` e propaga o motivo.

## Telas

Desenhadas e aprovadas no Pencil (`~/.pencil/documents/ad60db1a-7fae-4f8a-9995-98ff39aaf6ff/pencil-new.pen`).

**Web:** Login · Home · Buscar e pedir · Álbum · Pedidos · Biblioteca · Playlist
**Mobile (referência para o Expo):** Home · Buscar e pedir · Álbum · Now Playing

Tokens: fundo `#0A0A0B`, superfície `#121214`, elevado `#1B1B20`, linha `#26262C`, texto `#EDEDF0`, secundário `#9A9AA4`, acento `#22D3A8`, tinta sobre acento `#052E24`, atenção `#F5A524`, erro `#E5484D`. Tipografia Inter. Componentes reusáveis: `AlbumCard`, `PlayerBar`, `TabBar`, `MiniPlayer`.

## Decisões de UX que o desenho fixou

- **"Chegando" é seção de primeira classe na Home.** Um pedido em andamento é conteúdo, não notificação escondida — é o que diferencia do Navidrome.
- **A busca é uma só, com duas abas**: "na sua biblioteca" e "pedir álbum novo". O usuário não escolhe ferramenta, escolhe intenção.
- **Cada álbum do catálogo mostra um dos três estados** (`Pedir`, `Baixando 38%`, `Na biblioteca`), então nunca se pede duas vezes a mesma coisa.
- **O contrato de qualidade aparece na tela** ("MP3 320 ou melhor, fonte Soulseek"), para não haver surpresa sobre o que chega.

## Testes

- **BFF e gateway:** Vitest. O que tem lógica de verdade é a **normalização** (Subsonic → `Album`/`Track`) e o **mapeamento de estado do pedido** — é ali que os testes vão, com fixtures de resposta real capturadas do Navidrome e do Lidarr.
- **Sem mock do próprio código:** as fixtures são respostas reais gravadas, não invenções.
- **UI:** Testing Library nos componentes com lógica (fila do player, estado do botão de pedir). Não testar layout.
- ⚠️ **Antes de escrever o primeiro teste, invocar a skill `mutation-guard`** (regra global do Melqui): asserção de valor concreto, os dois ramos de cada condição, bordas, e o gate de matar ao menos um mutante.

## Critérios de aceitação

1. Login com a conta do Navidrome entra e persiste depois de recarregar a página.
2. A Home lista os álbuns reais da biblioteca com capa.
3. Tocar uma faixa funciona, com seek, próxima/anterior, e continua tocando ao navegar entre telas.
4. Buscar um artista que **não** está na biblioteca mostra a discografia com botão `Pedir`.
5. Pedir um álbum cria o pedido no Lidarr **de verdade** e ele aparece em "Chegando" com progresso que muda.
6. Um pedido que falha mostra **o motivo**, não só "falhou".
7. A API key do Lidarr não aparece em nenhuma resposta ao browser nem em env var da Vercel.
8. `npm run build` passa e o deploy na Vercel sobe sem erro de runtime.

## Riscos

| risco | mitigação |
|---|---|
| Túnel Cloudflare cai (depende do CT200, que já travou 2× em julho) | o app inteiro fica fora do ar; é aceito, e o débito de desacoplar o `cloudflared` do Coolify já está registrado no cofre |
| Latência do Navidrome pelo túnel atrapalha o player | pré-carregar a próxima faixa da fila; se não bastar, cachear metadados no BFF |
| CORS entre Vercel e Navidrome no streaming | o `<audio>` não exige CORS para tocar; se exigir para waveform/analyser, some no BFF |
| Uma faixa longa estourar limite de function | não acontece: áudio não passa pela Vercel |

## Fora de escopo

- Offline e PWA instalável (o Expo depois resolve isso melhor).
- Android Auto e CarPlay — continuam no Symfonium.
- Sincronizar playlist do Spotify.
- Multiusuário: é um app de uma pessoa. O login existe porque está publicado na internet, não para gerenciar contas.
- Editar tags e capas.
- Pedir por WhatsApp — avaliado e descartado em favor do app.
