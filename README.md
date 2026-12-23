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
- Importação das academias ao ar livre já cadastradas no OpenStreetMap para a área visível do mapa. Cada local importado recebe o nome da praça ou do parque onde fica; quando não há praça nem parque identificável, o nome é o tipo do local seguido da rua.
- Vista da rua nos locais importados que ainda não têm foto, pelas fotos abertas do Mapillary, sempre com crédito e com a marca "Vista da rua".

## Limitação importante do protótipo

Os dados ficam guardados **somente no navegador de cada aparelho** (IndexedDB). Ainda não há servidor: um local cadastrado em um celular não aparece em outro, e não há login. Toda a leitura e gravação passa por `src/store.ts`, que é o arquivo a trocar quando entrar um backend (por exemplo, Supabase).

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

### Vista da rua (Mapillary)

Para ligar a vista da rua, crie uma conta gratuita em mapillary.com, registre um aplicativo em mapillary.com/dashboard/developers e copie o "Client Token". No painel do Cloudflare, nas variáveis de build do projeto, crie `VITE_MAPILLARY_TOKEN` com esse valor e publique de novo. Sem a variável, o app funciona igual e só não busca a vista da rua. Para testar no computador, coloque a mesma variável em um arquivo `.env.local` (que não vai para o repositório).

## Estrutura

- `src/App.tsx`: telas de mapa, lista e novidades, e a navegação.
- `src/components/Landing.tsx`: página de entrada do site.
- `src/components/`: mapa, filtros, página do local e formulário de cadastro.
- `src/store.ts`: armazenamento dos locais.
- `src/osm.ts`: importação do OpenStreetMap.
- `src/streetView.ts`: vista da rua dos locais importados (Mapillary).
- `src/types.ts`: tipos de local, equipamentos e condições.
