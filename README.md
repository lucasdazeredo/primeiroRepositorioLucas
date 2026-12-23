# Onde Tem Barra

O mapa de quem treina na rua: barras, paralelas, praças e academias ao ar livre, mantidas por quem usa.

Este repositório contém o protótipo funcional do app, um web app instalável (PWA) feito com React, Vite e Leaflet sobre mapas do OpenStreetMap. O piloto começa por Piracicaba, SP.

## O que já funciona

- Página de entrada na raiz do site: apresenta o problema de quem treina na rua, como o app ajuda e as cidades com mais locais. O mapa fica em `#/mapa`, e o app instalado abre direto nele.
- Mapa com os locais e filtros por equipamento e condições (barra fixa, paralelas, iluminação etc.).
- Contas: conta própria ou login com Google. Quem tem conta envia locais e fotos para o mapa de todo mundo.
- Cadastro de local: fotos, posição no mapa ou pelo GPS, tipo de local e o que tem lá.
- Página do local: fotos, equipamentos, botão "Como chegar", confirmação de que o local ainda existe e relatos de mudanças ou problemas.
- Lista de locais, ordenada por distância quando a localização está ativa.
- Novidades: locais novos, confirmações e relatos.
- O app já abre com os principais locais do Brasil carregados: as academias ao ar livre e os pontos de calistenia do OpenStreetMap que ficam em praças, parques e praias com foto na Wikipédia. A lista vem pronta com o app, com nome, cidade e bairro, sem precisar buscar nada.
- Busca de locais novos do OpenStreetMap na área visível do mapa, para o que foi mapeado depois que a lista foi montada. Cada local do OpenStreetMap recebe o nome da praça ou do parque onde fica; quando não há praça nem parque identificável, o nome é o tipo do local seguido da rua.
- Foto do lugar (praça, parque ou praia) nos locais da lista que ninguém fotografou ainda: a imagem que a Wikipédia usa para ele, do Wikimedia Commons, sempre com a marca "Foto do lugar", o autor e a licença.

## Contas e banco compartilhado

Os locais e as fotos enviados por quem tem conta ficam em um banco de dados no Cloudflare (D1) e aparecem para todo mundo. O servidor é o próprio Worker que entrega o site: `worker/index.ts` atende os endereços que começam com `/api/`.

- **Conta:** a pessoa cria uma conta própria (nome, e-mail e senha) ou entra com o Google, quando ele está ligado (veja abaixo). Ainda não há confirmação de e-mail nem "esqueci minha senha", porque o app não envia e-mails.
- **Administrador:** a primeira conta criada no site publicado. É ela que aprova os envios, na aba Conta.
- **Regras:** ficam em `worker/rules.ts`. Hoje um local novo exige pelo menos uma foto (`requirePhoto`), e locais e fotos só aparecem para todos depois da aprovação do administrador (`requireApproval`). Trocar para `false` e publicar muda o comportamento.
- **Fotos:** ficam no mesmo banco. No plano gratuito do Cloudflare o banco comporta 500 MB, cerca de 2 mil fotos; perto disso, vale mover as fotos para o R2.
- **O que ainda fica só no aparelho:** confirmações ("ainda existe") e relatos, os locais importados pelo mapa e os locais cadastrados antes de existirem contas. Estes últimos ganham o botão "Enviar para todos" na página do local.

### Ligar o login com Google

No Google Cloud (console.cloud.google.com), crie um projeto, configure a tela de consentimento e crie uma credencial "ID do cliente OAuth" do tipo "Aplicativo da Web", com o URI de redirecionamento `https://SEU-ENDERECO/api/auth/google/callback` (um para cada endereço do site). No painel do Cloudflare, no Worker `ondetembarra`, em Settings > Variables and Secrets, crie os segredos `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`. Com os dois, o botão "Continuar com o Google" aparece sozinho.

## Como rodar

Requer Node.js 20 ou mais recente.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera a versão de produção em dist/
npm run preview  # serve a versão de produção
```

Para testar contas e envios no computador, rode também `npx wrangler dev` em outro terminal: ele sobe o servidor com um banco local, e o `npm run dev` encaminha `/api` para ele.

A câmera e o GPS do celular só funcionam em endereço `https` (ou em `localhost`).

## Publicação no Cloudflare

O site é publicado como um Worker do Cloudflare com arquivos estáticos, conectado a este repositório. Configuração do projeto no painel: comando de build `npm run build` e comando de deploy `npx wrangler deploy`. O arquivo `wrangler.toml` aponta para a pasta `dist/`, para o servidor em `worker/index.ts` e declara o banco D1 sem identificador: o wrangler cria o banco sozinho na primeira publicação e as tabelas são criadas pelo Worker no primeiro acesso.

Cada commit na branch `main` dispara uma publicação nova. Para conferir se ela deu certo, abra o Worker `ondetembarra` no painel do Cloudflare e veja a aba Deployments. Se a ligação com o GitHub cair, os commits feitos nesse intervalo não são publicados sozinhos depois: é preciso reconectar o repositório no painel e fazer um novo commit na `main`.

### Lista de locais que vem com o app

A lista é montada em duas etapas:

1. `node scripts/atualizar-locais.mjs` busca todos os locais do Brasil no OpenStreetMap e grava a lista completa em `scripts/dados/locais-todos.json` (cerca de 4.500 locais; esse arquivo não vai para o app). A primeira execução leva cerca de duas horas, porque o serviço gratuito de endereços aceita uma consulta por segundo.
2. `node scripts/atualizar-fotos.mjs` procura a foto de cada local e grava `src/data/locais-brasil.json`, que é publicado junto com o app, só com os locais que têm foto. Para publicar todos os locais, com foto onde houver, rode `node scripts/atualizar-fotos.mjs --todos`.

Os dois pedem Node 22.18 ou mais recente. Os dados dos locais são do OpenStreetMap (licença ODbL), com o crédito exibido no mapa.

Uma foto só entra quando é do mesmo lugar: a praça, o parque ou a praia que dá nome ao local precisa estar ligada a um item do Wikidata com imagem, pelo OpenStreetMap ou por ter o mesmo nome a até 1,5 km. As imagens são do Wikimedia Commons, têm licença livre e aparecem com o autor e a licença, consultados no próprio Commons.

Quem já tem locais no aparelho não perde nada: um local importado antes continua com as fotos, confirmações e relatos dele e não aparece duas vezes. Um local da lista só passa a ser gravado no aparelho quando a pessoa mexe nele.

## Estrutura

- `src/App.tsx`: telas de mapa, lista e novidades, e a navegação.
- `src/components/Landing.tsx`: página de entrada do site.
- `src/components/`: mapa, filtros, página do local e formulário de cadastro.
- `src/store.ts`: junta a lista pronta, os locais do aparelho e os do banco compartilhado.
- `src/api.ts` e `src/shared.ts`: conversa com o servidor (conta, locais e fotos compartilhados).
- `src/components/Account.tsx`: entrar, criar conta, meus envios e a fila de aprovação.
- `worker/index.ts` e `worker/rules.ts`: o servidor (contas, locais, fotos, aprovação) e as regras do cadastro.
- `src/baseList.ts` e `src/baseMerge.ts`: a lista de locais que vem com o app e como ela convive com os locais do aparelho.
- `scripts/atualizar-locais.mjs` e `scripts/atualizar-fotos.mjs`: montam essa lista a partir do OpenStreetMap e escolhem as fotos.
- `src/osm.ts`: importação do OpenStreetMap.
- `src/wikiPhoto.ts`: foto do lugar (Wikipédia / Wikimedia Commons) e o crédito dela.
- `src/types.ts`: tipos de local, equipamentos e condições.
