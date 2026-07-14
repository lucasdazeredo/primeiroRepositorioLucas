# Assistente IA de Recirculação (protótipo)

Plugin WordPress que insere um **chat com IA no meio dos artigos**: o leitor digita a dúvida, o Claude responde com base na matéria e sugere outros artigos do site — o padrão de recirculação usado por portais de notícias para aumentar páginas por sessão e impressões de anúncio.

## O que ele faz

1. Em cada post, insere um widget de chat após o parágrafo configurado (padrão: 3º).
2. **Com chave de API configurada (modo IA):** o leitor digita qualquer pergunta; o servidor WordPress chama a API do Claude passando o título e o trecho do artigo mais um catálogo de matérias candidatas; o modelo responde em até 3 frases e escolhe as matérias mais relevantes, exibidas como cards clicáveis.
3. **Sem chave (modo roteiro):** o chat segue um roteiro fixo oferecendo matérias relacionadas (tags → categoria → recentes).
4. Opcionalmente exibe um bloco de anúncio (AdSense ou outro HTML) dentro do próprio widget.

## Segurança e custo

- A chave da API fica **apenas no servidor** — o navegador chama um endpoint REST do próprio site (`/wp-json/air/v1/ask`), protegido por nonce.
- Limite de **10 perguntas por IP por hora** para conter custo e abuso.
- Perguntas limitadas a 400 caracteres; resposta estruturada (JSON Schema) garante saída previsível.
- Se a API falhar, o widget degrada com elegância: mostra as sugestões automáticas mesmo assim.
- Modelo configurável — padrão `claude-opus-4-8`; use `claude-haiku-4-5` para custo mínimo por pergunta.

## Instalação

1. Compacte a pasta `assistente-ia-recirculacao/` em um `.zip`.
2. No painel do WordPress: **Plugins → Adicionar novo → Enviar plugin**.
3. Ative e configure em **Configurações → Assistente IA**:
   - Chave da API da Anthropic (platform.claude.com)
   - Modelo, nome do assistente, parágrafo de inserção, quantidade de sugestões
   - Código do anúncio (opcional)

## Estrutura

- `assistente-ia-recirculacao.php` — plugin completo (injeção no conteúdo, endpoint REST, chamada à API do Claude via `wp_remote_post`, configurações, CSS/JS do widget).
- `demo.html` — demonstração navegável do widget (respostas simuladas localmente).

## Limitações do protótipo

- CSS/JS impressos inline junto ao widget; em produção, mover para `wp_enqueue_style/script`.
- Sem cache da consulta de relacionados nem streaming da resposta da IA.
- Sem métricas de clique; vale integrar eventos ao GA4 para medir a recirculação e o custo/benefício.
