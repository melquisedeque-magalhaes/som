# Som

**Ouvir e pedir música na mesma tela.** Um player self-hosted para a sua biblioteca
do Navidrome que também pede o que ainda não existe nela — sem você abrir o painel
de administração de nada.

![Tela inicial](docs/design/home.png)

## O problema

Quem monta um servidor de música em casa acaba com duas metades que não conversam:

- **Navidrome / Subsonic** toca o que você já tem, e não sabe pedir nada.
- **Lidarr** pede música, mas é um painel de administrador — não é onde alguém
  procura uma canção no sofá.
- Os clientes bonitos de Subsonic só tocam. Os que pedem não são bonitos.

Então pedir uma música virava: abrir o Lidarr, procurar o artista, achar o álbum,
monitorar, disparar busca, conferir a fila, esperar, voltar ao player. O Som é a
tentativa de matar esse caminho: **uma tela, com busca que toca e busca que pede.**

## O que ele faz

|  |  |
|---|---|
| **Toca** a sua biblioteca | fila, aleatório, repetição, favoritos, playlists, Media Session (controle na tela de bloqueio) |
| **Pede álbum** | catálogo do Lidarr, com estado ao vivo: procurando → baixando → importando → na biblioteca |
| **Pede MÚSICA** | o que o Lidarr não faz: busca faixa por nome de arquivo no Soulseek e traz a faixa avulsa |
| **Corrige o nome errado** | "ha jesus juliane" acha *AH, JESUS · Julliany Souza* |
| **Resgata o que o Lidarr recusa** | importa o áudio quando a identificação falha mas o arquivo está íntegro |
| **Apaga** | faixa ou álbum, direto da tela |

### Buscar e pedir

![Tela de busca](docs/design/buscar.png)

### Pedidos, com o estado real de cada um

![Tela de pedidos](docs/design/pedidos.png)

### Álbum e playlist

![Tela de álbum](docs/design/album.png)
![Tela de playlist](docs/design/playlist.png)

## Como funciona

```
navegador  ──►  app Next.js (Vercel ou onde você quiser)
                  │  cookie de sessão; nenhuma chave de API aqui
                  ▼
             som-gateway  (na SUA rede)
                  │  única porta para o resto; 8 rotas e nada além
                  ├──►  Navidrome   (biblioteca, login, playlists)
                  ├──►  Lidarr      (pedido de álbum)
                  └──►  slskd       (busca e download de faixa no Soulseek)
```

A separação existe por um motivo só: **a chave de API do Lidarr e a senha do
Navidrome nunca saem da sua rede.** O app hospedado fora fala apenas com o
gateway, autenticado por um token, e o gateway responde 404 para qualquer rota
fora do contrato — um token vazado consegue pedir música e mais nada.

## Rodando

### Do zero, com Docker

Se você não tem nada de pé, a stack inteira sobe junto:

```bash
cp docker/.env.example docker/.env    # preencha; nada tem padrão de propósito
docker compose -f docker/compose.example.yml --env-file docker/.env up -d
```

Depois, três passos que não dão para automatizar porque dependem de você:

1. **Navidrome** em `:4533` — a primeira visita cria o usuário administrador. Crie
   também um usuário de serviço (ex.: `som-app`) para o app e o gateway.
2. **Lidarr** em `:8686` — instale o plugin do slskd
   ([allquiet-hub/Lidarr.Plugin.Slskd](https://github.com/allquiet-hub/Lidarr.Plugin.Slskd)),
   cadastre o slskd como *indexer* e como *download client*, e aponte a *root
   folder* para `/data/musicas`. Copie a **API Key** para `docker/.env` e suba o
   gateway de novo.
3. **Perfil de qualidade** — o padrão do Lidarr aceita qualquer coisa. Escolha um
   (MP3-320 é um bom começo) e desligue o upgrade automático, senão ele fica
   rebaixando e substituindo o que já chegou.

### Com os serviços que você já tem

Você precisa de: **Navidrome** (ou outro servidor Subsonic), **Lidarr** e **slskd**
já no ar. O gateway roda junto deles; o app roda onde você quiser.

#### 1. gateway (na sua rede)

```bash
cd gateway
npm ci
cp .env.example .env   # LIDARR_URL, LIDARR_API_KEY, SLSKD_URL, SLSKD_API_KEY,
                       # NAVIDROME_INTERNAL_URL, SOM_GATEWAY_TOKEN
npm run build && npm start   # escuta em :8787
```

Ou por Docker, com o Dockerfile em `docker/som-gateway.Dockerfile`.

O gateway precisa **ver a pasta da biblioteca** (`/data/musicas` por padrão): é ele
quem move o arquivo resgatado e quem apaga o que você manda apagar.

#### 2. app

```bash
npm ci
cp .env.example .env.local   # aponte para o gateway e o Navidrome
npm run dev
```

Crie um **usuário de serviço** no Navidrome para o app (`som-app`), separado da sua
conta pessoal. O login do app é a conta Navidrome de cada pessoa.

### Testes

```bash
npm test              # app
cd gateway && npm test   # gateway
```

## Decisões que valem saber antes de contribuir

Coisas medidas contra os serviços reais, não deduzidas — mudar sem entender
quebra de um jeito silencioso:

- **O Soulseek casa TODAS as palavras do termo contra o nome do arquivo.** Quanto
  mais do título você digita, menos acha. Por isso uma busca do usuário abre até
  quatro variações e o resultado é a união delas.
- **Ele é sensível a acento.** `andre felipe` devolveu 0 arquivos; `andré felipe`,
  28. As duas formas são buscadas.
- **`/searches/{id}/responses` do slskd devolve `[]` até a busca fechar** (~30s).
  Ler no meio faz a tela dizer "nada encontrado" numa busca cheia de resultado.
- **Duas requisições simultâneas ao slskd levam 429.** As buscas são abertas em
  sequência.
- **O tamanho do arquivo tem de vir da resposta da busca**, em bytes exatos: com
  tamanho arredondado o Soulseek aborta a transferência em 0%.
- **O Lidarr exige 80% de confiança no casamento com o MusicBrainz** e as pastas do
  Soulseek dão 50-60%. Daí existir o resgate.
- **O caminho que o Navidrome reporta é virtual**, montado a partir das tags e não
  do disco. Apagar pelo caminho literal falha em silêncio.

Os testes cobrem cada uma dessas regras. Se um teste seu passa depois de você
inverter a regra que ele deveria proteger, ele não está testando nada.

## Licença

MIT — veja [LICENSE](LICENSE).
