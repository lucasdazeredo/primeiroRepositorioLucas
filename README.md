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
- O app já abre com os locais do Brasil carregados: a lista de academias ao ar livre e pontos de calistenia do OpenStreetMap vem pronta com o app, com nome, cidade e bairro, sem precisar buscar nada.
- Busca de locais novos do OpenStreetMap na área visível do mapa, para o que foi mapeado depois que a lista foi montada. Cada local do OpenStreetMap recebe o nome da praça ou do parque onde fica; quando não há praça nem parque identificável, o nome é o tipo do local seguido da rua.
- Vista da rua nos locais importados que ainda não têm foto, pelas fotos abertas do Mapillary, sempre com crédito e com a marca "Vista da rua".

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

A lista fica em `src/data/locais-brasil.json` e é publicada junto com o app. Para atualizá-la com o que mudou no OpenStreetMap, rode `node scripts/atualizar-locais.mjs` (Node 22.18 ou mais recente) e envie o arquivo gerado. A primeira execução leva cerca de duas horas, porque o serviço gratuito de endereços aceita uma consulta por segundo. Os dados são do OpenStreetMap (licença ODbL), com o crédito exibido no mapa.

Quem já tem locais no aparelho não perde nada: um local importado antes continua com as fotos, confirmações e relatos dele e não aparece duas vezes. Um local da lista só passa a ser gravado no aparelho quando a pessoa mexe nele.

### Vista da rua (Mapillary)

Para ligar a vista da rua, crie uma conta gratuita em mapillary.com, registre um aplicativo em mapillary.com/dashboard/developers e copie o "Client Token". No painel do Cloudflare, nas variáveis de build do projeto, crie `VITE_MAPILLARY_TOKEN` com esse valor e publique de novo. Sem a variável, o app funciona igual e só não busca a vista da rua. Para testar no computador, coloque a mesma variável em um arquivo `.env.local` (que não vai para o repositório).

## Estrutura

- `src/App.tsx`: telas de mapa, lista e novidades, e a navegação.
- `src/components/Landing.tsx`: página de entrada do site.
- `src/components/InfoPages.tsx`: páginas Sobre (`#/sobre`), Termos de uso (`#/termos`), Política de privacidade (`#/privacidade`) e Contato (`#/contato`). O nome do responsável e o e-mail público ficam em `src/siteInfo.ts`. `src/Root.tsx` escolhe entre essas páginas e o app.
- `src/components/`: mapa, filtros, página do local e formulário de cadastro.
- `src/store.ts`: armazenamento dos locais.
- `src/baseList.ts` e `src/baseMerge.ts`: a lista de locais que vem com o app e como ela convive com os locais do aparelho.
- `scripts/atualizar-locais.mjs`: monta essa lista a partir do OpenStreetMap.
- `src/osm.ts`: importação do OpenStreetMap.
- `src/streetView.ts`: vista da rua dos locais importados (Mapillary).
- `src/types.ts`: tipos de local, equipamentos e condições.
