# Contexto do Projeto — Assistente IA de Recirculação

> Documento de contexto gerado em 14/07/2026, resumindo a análise, as decisões e o protótipo desenvolvido nesta sessão.

## 1. Origem da ideia

O ponto de partida foi um exemplo real de portal de notícias:

- **Página analisada:** [Portal Tempo Novo — "Novo RG: mutirão vai emitir carteira de identidade sem agendamento durante 3 dias"](https://www.portaltemponovo.com.br/novo-rg-mutirao-vai-emitir-carteira-de-identidade-sem-agendamento-durante-3-dias/)
- **O que chamou atenção:** o site tem uma **IA própria embutida no meio do conteúdo do artigo**, onde o leitor digita a própria dúvida e recebe resposta na hora, além de sugestões de outros artigos do site — tudo cercado de anúncios.

### Por que esse padrão existe (modelo de negócio)

É uma estratégia de **recirculação de audiência**: em vez de o leitor sair após ler a matéria, o chat o conduz para mais 2 ou 3 artigos. Cada clique gera uma nova pageview, e cada pageview carrega um novo conjunto de anúncios (AdSense/programática). O widget de IA funciona como isca de engajamento, aumentando **páginas por sessão** e **tempo de permanência** — as duas métricas que multiplicam a receita de sites de notícias.

> Observação técnica: não foi possível inspecionar o HTML do site de exemplo (bloqueio anti-bot 403 e restrições de rede do ambiente), então o fornecedor exato do widget deles não foi identificado. O protótipo foi construído do zero seguindo o mesmo padrão de UX.

## 2. Objetivo

Replicar (e melhorar) esse padrão para o site do Lucas:

- **Site alvo:** es.gnsseo.com
- **Plataforma:** WordPress
- **Entrega:** protótipo funcional para avaliação

## 3. O que foi construído

### 3.1 Plugin WordPress — `assistente-ia-recirculacao/`

Plugin em arquivo único (`assistente-ia-recirculacao.php`) que insere um widget de chat após o parágrafo configurado (padrão: 3º) em todos os posts.

**Dois modos de operação:**

| Modo | Quando | Comportamento |
|---|---|---|
| **IA real** | Chave da API da Anthropic configurada | O leitor digita qualquer pergunta; o Claude responde com base no artigo e escolhe as matérias mais relevantes do site |
| **Roteiro** | Sem chave configurada | Chat com script fixo oferecendo matérias relacionadas (tags → categoria → recentes) |

**Fluxo da versão com IA:**

1. O leitor digita a pergunta no widget
2. O navegador chama o endpoint REST do próprio site: `POST /wp-json/air/v1/ask` (a chave da API **nunca** vai ao navegador)
3. O servidor monta o contexto — título + trecho do artigo (2.000 caracteres) + catálogo de até 12 matérias candidatas — e chama a API do Claude (`wp_remote_post`)
4. A resposta usa **saída estruturada** (JSON Schema): `{ answer, suggestion_indexes }`
5. O widget exibe a resposta em até 3 frases + cards clicáveis das matérias escolhidas

**Proteções implementadas:**

- Chave da API somente no servidor; endpoint protegido por nonce REST
- Limite de **10 perguntas por IP por hora** (transient) — controle de custo e abuso
- Perguntas limitadas a **400 caracteres**
- Instrução ao modelo: não inventar datas/valores/locais, admitir quando a matéria não traz a informação, não dar aconselhamento jurídico/médico
- Degradação elegante: se a API falhar, mostra as sugestões automáticas mesmo assim
- Tratamento de `stop_reason: refusal`

**Configurações (painel → Configurações → Assistente IA):**

- Chave da API da Anthropic
- Modelo (padrão `claude-opus-4-8`; `claude-haiku-4-5` para custo mínimo por pergunta)
- Nome do assistente, parágrafo de inserção, quantidade de sugestões
- Código de anúncio (AdSense/HTML) exibido dentro do widget

### 3.2 Demo interativa — `demo.html`

Página estática que simula um artigo do portal com o widget completo (chat digitável, cards, placeholders de anúncio). As respostas da demo são simuladas localmente por palavras-chave — na versão WordPress, quem responde é o Claude de verdade.

- **Artifact publicado:** https://claude.ai/code/artifact/f46f1e5a-659b-486b-b85e-49d0697a18c0

## 4. Como instalar no es.gnsseo.com

1. Compactar a pasta `assistente-ia-recirculacao/` em `.zip`
2. WordPress → **Plugins → Adicionar novo → Enviar plugin** → ativar
3. **Configurações → Assistente IA** → colar a chave da API (obter em platform.claude.com)
4. Abrir qualquer post e testar o chat

Sem a chave, o plugin já funciona no modo roteiro (sem custo).

## 5. Histórico de versões

| Versão | Commit | O que entrou |
|---|---|---|
| 0.1.0 | `7d50c62` | Widget de chat com roteiro fixo + sugestões automáticas + espaço de anúncio + demo |
| 0.2.0 | `ee86060` | Chat interativo com IA real: campo de digitação, endpoint REST, chamada à API do Claude, rate limit, saída estruturada, demo com IA simulada |

Branch de desenvolvimento: `claude/bold-feynman-6um602`

## 6. Limitações do protótipo e próximos passos

**Limitações conhecidas:**

- CSS/JS impressos inline junto ao widget (em produção, mover para `wp_enqueue_style/script`)
- Sem cache da consulta de matérias relacionadas
- Sem streaming da resposta da IA (a resposta chega completa, após alguns segundos)
- Sem métricas de clique

**Evoluções sugeridas:**

1. **Métricas no GA4** — medir cliques nos cards e comprovar o ganho de páginas/sessão vs. custo da API
2. **Cache/transients** — cachear catálogo de candidatas e respostas a perguntas frequentes por artigo
3. **Streaming** — resposta aparecendo palavra a palavra (melhor percepção de velocidade)
4. **Mensagem de abertura personalizada por artigo** — gerada pela IA junto com a publicação
5. **A/B test** — modo IA vs. modo roteiro, medindo recirculação de cada um
