# Contexto — Publicação automática dos funis de quiz no WordPress

Este documento dá ao Claude Code tudo o que ele precisa para **publicar os funis de quiz** (HTML pronto) como páginas WordPress, de forma automática e correta. Foi escrito a partir de uma sessão inteira de construção e depuração — as seções com ⚠️ são bugs reais já enfrentados; respeite-as à risca.

> Coloque este arquivo como `CLAUDE.md` na raiz do projeto (o Claude Code o lê automaticamente). Se já existir um, mescle.

---

## 1. O que são esses funis

São **quizzes evergreen** de tráfego (arbitragem display): o usuário chega por anúncio, responde 6 perguntas, vê um resultado e, no caminho, é monetizado por JoinAds/GAM (intersticial, Content1 e rewarded). Cada funil é um conjunto de **9 páginas HTML estáticas** que viram **9 páginas WordPress hierárquicas**.

O objetivo da automação: pegar os arquivos HTML de um funil e publicá-los como páginas WP, com os slugs, hierarquia, indexação e template corretos — sem quebrar os scripts nem o CSS.

---

## 2. Anatomia de um funil (9 páginas)

Todo funil tem a mesma estrutura. Exemplo com o funil **alma-gemea**:

| Arquivo | Vira a página | URL final | Indexação |
|---|---|---|---|
| `index.html` | hub (raiz do funil) | `/{hub}/` | **index,follow** |
| `p1.html` | pergunta-1 | `/{hub}/pergunta-1/` | noindex,follow |
| `p2.html` | pergunta-2 | `/{hub}/pergunta-2/` | noindex,follow |
| `p3.html` | pergunta-3 | `/{hub}/pergunta-3/` | noindex,follow |
| `p4.html` | pergunta-4 | `/{hub}/pergunta-4/` | noindex,follow |
| `p5.html` | pergunta-5 | `/{hub}/pergunta-5/` | noindex,follow |
| `p6.html` | pergunta-6 | `/{hub}/pergunta-6/` | noindex,follow |
| `calculando.html` | calculando | `/{hub}/calculando/` | noindex,follow |
| `resultado.html` | resultado | `/{hub}/resultado/` | **index,follow** |

- As 8 páginas internas são **filhas** do hub (campo `parent` no WP). A hierarquia é o que produz a URL `/{hub}/pergunta-1/`.
- Fluxo do usuário: hub → pergunta-1 → … → pergunta-6 → calculando → (rewarded) → resultado.
- **Slugs em português** usam `pergunta-N`; **em espanhol** usam `pregunta-N`. Não troque: os links internos do HTML são fixos.

---

## 3. Funis prontos para publicar

| Funil | Domínio | Slug do hub | Idioma | Prefixo CSS | Eventos (GA4/dataLayer) | sessionStorage |
|---|---|---|---|---|---|---|
| Qual signo é a sua alma gêmea? | **gnsseo.com** | `alma-gemea` | pt-BR | `.alg-` | `cz_alma_*` | `alg_s` |
| ¿Qué tipo de persona eres? | **co.cafezall.com** | `test-personalidad` | es-CO | `.tpr-` | `cz_test_*` | `tpr_s` |
| ¿Qué animal eres? | **co.cafezall.com** | `test-animal` | es-CO | `.qae-` | `cz_animal_*` | `qae_s` |

Eventos por funil: `*_p2` (dispara ao **entrar na pergunta-1** — é a conversão primária do Google Ads), `*_p3` (entra na calculando), `*_result` (resultado renderizado), `*_deep` (clique em cross-CTA), `*_share` (compartilhar).

---

## 4. Pré-requisitos no WordPress (conferir antes de publicar)

1. **Permalinks:** Configurações → Links permanentes → **"Nome do post"** (`/%postname%/`). Sem isso, as URLs filhas não resolvem e os links internos quebram.
2. **Usuário com `unfiltered_html`:** publique com um **Administrator** (em single-site, Administrator tem `unfiltered_html`). Isso é o que impede o WordPress de **apagar os `<script>`** do conteúdo. Ver ⚠️ 6.2.
3. **Application Password:** crie em Usuários → Perfil → Application Passwords. É a credencial para a REST API.
4. **Tema Kadence (é o tema em uso):** as páginas do funil devem usar layout **Fullwidth** e **com o título da página desabilitado** (Kadence permite por página, em "Page Layout"). Isso evita H1 duplicado (o funil já tem o seu H1) e remove sidebar/títulos do tema. Ver ⚠️ 6.5.
5. **Rank Math** ativo (controla o `robots` real — ver seção 7).
6. **Script global da JoinAds** já instalado no header/footer do tema (site-wide). As páginas só trazem os `<div joinadscode>` e o botão de reward; o controller que os preenche é global. Ver seção 8.

---

## 5. Publicação via REST API

Endpoint: `POST https://{dominio}/wp-json/wp/v2/pages`
Auth: Basic com usuário + Application Password.

**Ordem obrigatória:** criar o **hub primeiro** (para obter o `id`), depois as 8 filhas com `parent = id_do_hub`.

Payload por página:
```json
{
  "title":  "Qual signo é a sua alma gêmea?",
  "slug":   "alma-gemea",
  "parent": 0,
  "status": "publish",
  "content": "<...fragmento HTML...>"
}
```

### 5.1 ⚠️ Publique o FRAGMENTO, não o documento inteiro

Os arquivos são documentos completos (`<!doctype><html><head>…</head><body>…</body></html>`). No campo `content` do WordPress deve ir **apenas**:

- o `<style>…</style>` que está no `<head>`, **mais**
- todo o conteúdo de dentro do `<body>` (o `<div class="{prefixo}-wrap">…</div>` e os `<script>…</script>`).

Descarte `doctype`, `html`, `head`, `title`, `meta`. (O `<title>` e o `<meta robots>` do arquivo **não valem** dentro da página — o título vem do campo `title`/Rank Math e o robots vem do Rank Math; ver seção 7.)

Extração sugerida (Python / BeautifulSoup):
```python
from bs4 import BeautifulSoup
def to_fragment(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    style = soup.head.find("style")
    style_html = str(style) if style else ""
    body_html = soup.body.decode_contents()  # inner HTML do body (wrap + scripts)
    return style_html + "\n" + body_html
```

### 5.2 Esqueleto de publicação (referência — adapte)
```python
import requests, os
from bs4 import BeautifulSoup

SITE = "https://gnsseo.com"
USER = os.environ["WP_USER"]
APP_PASS = os.environ["WP_APP_PASS"]          # Application Password
AUTH = (USER, APP_PASS)
API  = f"{SITE}/wp-json/wp/v2/pages"

# arquivo -> (slug, título WP, robots)
PAGES = [
    ("index.html",      "alma-gemea",  "Qual signo é a sua alma gêmea?",        "index"),
    ("p1.html",         "pergunta-1",  "Pergunta 1 de 6",                        "noindex"),
    ("p2.html",         "pergunta-2",  "Pergunta 2 de 6",                        "noindex"),
    ("p3.html",         "pergunta-3",  "Pergunta 3 de 6",                        "noindex"),
    ("p4.html",         "pergunta-4",  "Pergunta 4 de 6",                        "noindex"),
    ("p5.html",         "pergunta-5",  "Pergunta 5 de 6",                        "noindex"),
    ("p6.html",         "pergunta-6",  "Pergunta 6 de 6",                        "noindex"),
    ("calculando.html", "calculando",  "Descobrindo a sua alma gêmea",           "noindex"),
    ("resultado.html",  "resultado",   "O resultado do teste de alma gêmea",     "index"),
]

def fragment(path):
    soup = BeautifulSoup(open(path, encoding="utf-8").read(), "html.parser")
    style = str(soup.head.find("style") or "")
    return style + "\n" + soup.body.decode_contents()

def publish(slug, title, content, parent):
    payload = {"title": title, "slug": slug, "content": content,
               "status": "publish", "parent": parent}
    r = requests.post(API, json=payload, auth=AUTH); r.raise_for_status()
    return r.json()["id"]

# 1) hub primeiro
hub_file, hub_slug, hub_title, hub_robots = PAGES[0]
hub_id = publish(hub_slug, hub_title, fragment(hub_file), 0)
# 2) filhas
for f, slug, title, robots in PAGES[1:]:
    publish(slug, title, fragment(f), hub_id)
```
Depois de criar cada página, **defina o robots no Rank Math** (seção 7) e **aplique o layout Kadence Fullwidth sem título** (seção 6.5).

### 5.3 Alternativa: WP-CLI
`wp post create --post_type=page --post_status=publish --post_title="…" --post_name="alma-gemea" --post_content="$(cat fragmento.html)"` e, para as filhas, `--post_parent=<id>`. O WP-CLI roda como admin do sistema e **respeita `unfiltered_html`**, o que reduz o risco de script stripping.

---

## 6. ⚠️ Armadilhas críticas (cada uma já quebrou o funil)

### 6.1 Permalinks absolutos — o slug do hub é sagrado
Todos os links internos (CTA, opções das perguntas, navegação, reward, cross-CTAs) são **caminhos absolutos** embutidos no HTML, por exemplo `/alma-gemea/pergunta-1/`, `/alma-gemea/calculando/`, `/alma-gemea/resultado/`.
- O slug do hub e os slugs das filhas **têm que bater exatamente** com os do HTML.
- **Não renomeie o hub** depois de publicado sem regenerar o HTML — todos os links quebram.
- Confirme permalink `/%postname%/`.

### 6.2 Script stripping (o bug mais perigoso da automação)
O WordPress remove `<script>` do conteúdo quando o autor não tem `unfiltered_html`. Se os scripts sumirem:
- o **resultado** não é calculado (trava no valor padrão),
- a **calculando** não anima nem libera o botão,
- o **tracking** (`cz_*`) não dispara,
- a **rede de segurança do rewarded** não funciona.

Prevenção: publicar como **Administrator com `unfiltered_html`** (ou via WP-CLI). **Validação obrigatória** após publicar: abrir o fonte da página no frontend e confirmar que os `<script data-cfasync="false">` continuam lá. Se sumiram, o usuário/método não tem `unfiltered_html` — corrija antes de seguir.
(Os `onclick` inline das opções **sobrevivem** ao stripping porque são atributos, não `<script>` — por isso a navegação foi construída assim. Mas o resultado dinâmico depende de `<script>`.)

### 6.3 Cloudflare Rocket Loader
Embrulha/atrasa scripts inline e os quebra. Os scripts do funil já trazem `data-cfasync="false"` (o Rocket Loader os ignora). Se algum processo re-sanitizar o HTML e remover esse atributo, reintroduza-o. Em caso de problema persistente, desligue o Rocket Loader (Cloudflare → Speed → Optimization) ou crie uma regra para as URLs do funil.

### 6.4 WP Rocket — "Delay JavaScript Execution"
Adia todo o JS até a primeira interação, o que mata o primeiro clique e o resultado. **Exclua as URLs do funil** (`/{hub}/*`) do Delay JS, e do Combine/Minify JS se estiverem ativos. (No painel do WP Rocket → File Optimization.)

### 6.5 Kadence: layout Fullwidth + título desligado
Cada página do funil deve usar **Page Layout = Fullwidth** e **título da página desativado** no Kadence. Sem isso: o tema injeta header grande, sidebar e um H1 com o título da página — gerando **H1 duplicado** (o funil já tem H1) e poluindo a tela do quiz. Pode ser feito por página no metabox do Kadence, ou via postmeta na automação (chaves do Kadence: `_kad_post_layout`/`_kad_post_content_style`/`_kad_post_title` — confirme os nomes na instalação, variam por versão).

### 6.6 CSS já está escopado (não mexer)
Todo o CSS vive em `.{prefixo}-wrap` (`.alg-`, `.tpr-`, `.qae-`). Não vaza para o tema. **Não publique dois funis com o mesmo prefixo na mesma página.** Cada funil já tem prefixo único.

### 6.7 AdInserter não funciona em Páginas
Por isso o bloco **Content1** está embutido no HTML como `<div joinadscode="Content1"></div>`. Não tente configurar AdInserter para essas páginas.

---

## 7. SEO / Rank Math (robots)

O `robots` **real** da página é controlado pelo Rank Math (ele escreve o `<head>` real), **não** pelo `<meta robots>` do arquivo (que é descartado no fragmento). Portanto, defina por página:

- **Hub** e **resultado** → `index, follow`
- **pergunta-1…6** e **calculando** → `noindex, follow`

Via REST, se o Rank Math estiver com a opção de REST/meta habilitada, use o postmeta `rank_math_robots` (array, ex.: `["noindex","follow"]`). Se não, defina manualmente na aba SEO de cada página, ou via WP-CLI `wp post meta update <id> rank_math_robots '["noindex","follow"]' --format=json`. Confirme o comportamento numa página de teste (inspecionar o `<head>` do frontend).

Título e descrição de SEO: use o `<title>` que está em cada arquivo como base para o campo `title` da página (e/ou `rank_math_title`).

---

## 8. Anúncios (JoinAds / GAM) — pré-requisito do site

As páginas trazem:
- `<div joinadscode="Content1"></div>` (banner no corpo),
- o botão de **reward** no modal da calculando: `<a href="#" data-url="/{hub}/resultado/" onclick="window.wrapper.openReward()" joinadscode="reward">`,
- o **intersticial** é disparado pelo script global da Join na navegação.

O **controller global da JoinAds** (que preenche esses slots e executa `window.wrapper.openReward()`) precisa já estar instalado no site (header/footer do tema), site-wide. A automação **não** insere isso. Em domínio novo sem a Join configurada, os anúncios simplesmente não aparecem — mas o funil continua funcionando (há rede de segurança no rewarded; ver 9).

---

## 9. Checklist de validação pós-publicação

Rode em **desktop e mobile**:

- [ ] Permalink `/%postname%/` ativo; URLs resolvem como `/{hub}/pergunta-1/` etc.
- [ ] Hub + 8 filhas publicadas, hierarquia correta (filhas com `parent` = hub).
- [ ] **Fonte da página mostra os `<script data-cfasync="false">`** (não foram strippados) — ver 6.2.
- [ ] CTA do hub navega para `pergunta-1`.
- [ ] Responder as 6 perguntas avança corretamente e some pontos (sessionStorage `{prefixo}_s`).
- [ ] Calculando anima, mostra "Pronto!/Listo!" e o botão de revelar.
- [ ] Botão revelar abre o **modal de consentimento**; "Ver anúncio e continuar" dispara o rewarded.
- [ ] Ao **fechar o rewarded** (com ou sem anúncio) a página vai para `/{hub}/resultado/` (rede de segurança via evento `rewardedSlotClosed`).
- [ ] Resultado **renderiza dinamicamente** (varia conforme as respostas; não fica fixo no padrão).
- [ ] Robots: `noindex` nas perguntas + calculando; `index` no hub + resultado (inspecionar `<head>`).
- [ ] Kadence Fullwidth sem título (sem H1 duplicado, sem sidebar).
- [ ] Rocket Loader / WP Rocket Delay JS não quebram o fluxo (ver 6.3 / 6.4).

---

## 10. Convenções para novos funis (quando gerar mais)

- **Prefixo CSS único** por funil (`.xxx-`), **sessionStorage key única** (`xxx_s`), **eventos** `cz_<tema>_*`, **base** `/{hub}/`.
- 4 perfis de resultado = 4 **keys de 1 letra** (ex.: alma-gemea usa `F/T/A/G`; personalidad `E/A/M/L`; animal `L/D/B/Z`).
- Slugs: `pergunta-1..6` (pt) / `pregunta-1..6` (es) + `calculando` + `resultado`, todos filhos do hub.
- Indexação: `index` no hub e resultado; `noindex,follow` nas perguntas e calculando.
- Idioma: traduzir **todo** o chrome (botões, progresso, calculando, modal, footer), não só o tema.
- **Cross-CTAs** do resultado apontam para outros hubs do **mesmo domínio**, em caminho absoluto. O loop de cross-test só fecha quando ≥2 hubs existem.
- Manter as blindagens: CSS escopado em `.{prefixo}-wrap`; navegação por `<a href>` + `onclick` inline; `data-cfasync="false"` em todos os `<script>`; reward no padrão exato da Join + rede de segurança `rewardedSlotClosed`.

> Os funis foram produzidos por geradores Python (`build*.py`) que montam os 9 HTML a partir de listas de perguntas/perfis. Se o objetivo passar a ser **gerar** novos funis (e não só publicá-los), peça esses geradores — eles centralizam a estrutura e as blindagens, e criar um funil novo é trocar só o conteúdo (perguntas, 4 perfis, textos editoriais) e o prefixo/slug/idioma.
