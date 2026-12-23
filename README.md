# Onde Tem Barra

O mapa de quem treina na rua: barras, paralelas, praças e academias ao ar livre, mantidas por quem usa.

Este repositório contém o protótipo funcional do app, um web app instalável (PWA) feito com React, Vite e Leaflet sobre mapas do OpenStreetMap. O piloto começa por Piracicaba, SP.

## O que já funciona

- Página de entrada na raiz do site: apresenta o problema de quem treina na rua, como o app ajuda e as cidades com mais locais. O mapa fica em `#/mapa`, e o app instalado abre direto nele.
- Mapa com os locais e filtros por equipamento e condições (barra fixa, paralelas, iluminação etc.).
- Cadastro de local: fotos, posição no mapa ou pelo GPS, tipo de local e o que tem lá.
- Página do local: fotos, equipamentos, botão "Como chegar", confirmação de que o local ainda existe e relatos de mudanças ou problemas.
- Lista de locais, ordenada por distância quando a localização está ativa.
- Novidades: locais novos, confirmações e relatos.
- O app já abre com os principais locais do Brasil carregados: as academias ao ar livre e os pontos de calistenia do OpenStreetMap que ficam em praças, parques e praias com foto na Wikipédia. A lista vem pronta com o app, com nome, cidade e bairro, sem precisar buscar nada.
- Busca de locais novos do OpenStreetMap na área visível do mapa, para o que foi mapeado depois que a lista foi montada. Cada local do OpenStreetMap recebe o nome da praça ou do parque onde fica; quando não há praça nem parque identificável, o nome é o tipo do local seguido da rua.
- Foto do lugar (praça, parque ou praia) nos locais da lista que ninguém fotografou ainda: a imagem que a Wikipédia usa para ele, do Wikimedia Commons, sempre com a marca "Foto do lugar", o autor e a licença.

## Limitação importante do protótipo

O que cada pessoa cadastra ou altera (locais novos, fotos, confirmações e relatos) fica guardado **somente no navegador do aparelho dela** (IndexedDB). Ainda não há servidor: um local cadastrado em um celular não aparece em outro, e não há login. Só a lista que vem com o app é igual para todo mundo. Toda a leitura e gravação passa por `src/store.ts`, que é o arquivo a trocar quando entrar um backend (por exemplo, Supabase).

## Como rodar

Requer Node.js 20 ou mais recente.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm run build    # gera a versão de produção em dist/
npm run preview  # serve a versão de produção
```

A câmera e o GPS do celular só funcionam em endereço `https` (ou em `localhost`).

## Publicação no Cloudflare

O site é publicado como um Worker do Cloudflare com arquivos estáticos, conectado a este repositório. Configuração do projeto no painel: comando de build `npm run build` e comando de deploy `npx wrangler deploy`. O arquivo `wrangler.toml` aponta para a pasta `dist/`.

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
- `src/store.ts`: armazenamento dos locais.
- `src/baseList.ts` e `src/baseMerge.ts`: a lista de locais que vem com o app e como ela convive com os locais do aparelho.
- `scripts/atualizar-locais.mjs` e `scripts/atualizar-fotos.mjs`: montam essa lista a partir do OpenStreetMap e escolhem as fotos.
- `src/osm.ts`: importação do OpenStreetMap.
- `src/wikiPhoto.ts`: foto do lugar (Wikipédia / Wikimedia Commons) e o crédito dela.
- `src/types.ts`: tipos de local, equipamentos e condições.
