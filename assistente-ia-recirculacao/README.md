# Assistente IA de Recirculação (protótipo)

Plugin WordPress que insere um **assistente em formato de chat no meio dos artigos**, sugerindo outras matérias do próprio site — o mesmo padrão de recirculação usado por portais de notícias para aumentar páginas por sessão e impressões de anúncio.

## O que ele faz

1. Em cada post, insere um widget de chat após o parágrafo configurado (padrão: 3º).
2. O "assistente" cumprimenta o leitor com efeito de digitação e pergunta se ele quer ver matérias relacionadas.
3. Ao aceitar, exibe cards com links para outros posts do site, escolhidos automaticamente por **tags → categoria → mais recentes**.
4. Opcionalmente exibe um bloco de anúncio (AdSense ou outro HTML) dentro do próprio widget.

> Observação: neste protótipo o "chat" segue um roteiro fixo — não há chamada a uma API de IA em tempo real. A seleção de matérias é dinâmica (feita pelo WordPress). Uma evolução natural é gerar a mensagem e a seleção via API do Claude.

## Instalação

1. Compacte a pasta `assistente-ia-recirculacao/` em um `.zip`.
2. No painel do WordPress: **Plugins → Adicionar novo → Enviar plugin**.
3. Ative e configure em **Configurações → Assistente IA**:
   - Nome do assistente
   - Parágrafo onde o widget aparece
   - Quantidade de matérias sugeridas
   - Código do anúncio (opcional)

## Estrutura

- `assistente-ia-recirculacao.php` — plugin completo (filtro `the_content`, busca de relacionados, página de configurações, CSS/JS do widget).

## Limitações do protótipo

- CSS/JS são impressos inline junto ao widget; em produção, mover para arquivos enfileirados com `wp_enqueue_style/script`.
- Sem cache da consulta de relacionados (adicionar transient em sites com muito tráfego).
- Sem métricas de clique; vale integrar eventos ao GA4 para medir a recirculação gerada.
