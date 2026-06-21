#!/usr/bin/env python3
"""
Publicador de funis de quiz no WordPress (gnsseo.com / cafezall.com).

Segue o CLAUDE.md do projeto. Publica os 9 HTML de um funil como paginas WP
hierarquicas (hub + 8 filhas), define o robots no Rank Math e aplica o layout
Fullwidth do Kadence, e valida que os <script> nao foram strippados.

Uso:
    export WP_USER="seu_admin"
    export WP_APP_PASS="xxxx xxxx xxxx xxxx xxxx xxxx"   # Application Password
    python publish_funnel.py --funnel alma-gemea --dir ./alma-gemea

Pre-requisitos (ver CLAUDE.md secao 4):
    - Permalinks "/%postname%/"
    - Publicar com Administrator (unfiltered_html) -> nao apaga os <script>
    - Rank Math ativo; Kadence como tema
    - pip install requests beautifulsoup4
"""

import argparse
import os
import sys
import time

import requests
from bs4 import BeautifulSoup

# ---------------------------------------------------------------------------
# Configuracao por funil (CLAUDE.md secao 3). Cada funil define dominio, slugs,
# titulos WP e robots por pagina, na ORDEM de publicacao (hub primeiro).
# Tupla por pagina: (arquivo, slug, titulo_wp, robots)  robots in {"index","noindex"}
# ---------------------------------------------------------------------------
FUNNELS = {
    "alma-gemea": {
        "site": "https://gnsseo.com",
        "lang": "pt-BR",
        "pages": [
            ("index.html",      "alma-gemea",  "Qual signo é a sua alma gêmea?",      "index"),
            ("p1.html",         "pergunta-1",  "Pergunta 1 de 6",                     "noindex"),
            ("p2.html",         "pergunta-2",  "Pergunta 2 de 6",                     "noindex"),
            ("p3.html",         "pergunta-3",  "Pergunta 3 de 6",                     "noindex"),
            ("p4.html",         "pergunta-4",  "Pergunta 4 de 6",                     "noindex"),
            ("p5.html",         "pergunta-5",  "Pergunta 5 de 6",                     "noindex"),
            ("p6.html",         "pergunta-6",  "Pergunta 6 de 6",                     "noindex"),
            ("calculando.html", "calculando",  "Descobrindo a sua alma gêmea",        "noindex"),
            ("resultado.html",  "resultado",   "O resultado do teste de alma gêmea",  "index"),
        ],
    },
    "test-personalidad": {
        "site": "https://co.cafezall.com",
        "lang": "es-CO",
        "pages": [
            ("index.html",      "test-personalidad", "¿Qué tipo de persona eres?",  "index"),
            ("p1.html",         "pregunta-1",        "Pregunta 1 de 6",             "noindex"),
            ("p2.html",         "pregunta-2",        "Pregunta 2 de 6",             "noindex"),
            ("p3.html",         "pregunta-3",        "Pregunta 3 de 6",             "noindex"),
            ("p4.html",         "pregunta-4",        "Pregunta 4 de 6",             "noindex"),
            ("p5.html",         "pregunta-5",        "Pregunta 5 de 6",             "noindex"),
            ("p6.html",         "pregunta-6",        "Pregunta 6 de 6",             "noindex"),
            ("calculando.html", "calculando",        "Calculando tu resultado",     "noindex"),
            ("resultado.html",  "resultado",         "El resultado de tu test",     "index"),
        ],
    },
    "test-animal": {
        "site": "https://co.cafezall.com",
        "lang": "es-CO",
        "pages": [
            ("index.html",      "test-animal", "¿Qué animal eres?",         "index"),
            ("p1.html",         "pregunta-1",  "Pregunta 1 de 6",           "noindex"),
            ("p2.html",         "pregunta-2",  "Pregunta 2 de 6",           "noindex"),
            ("p3.html",         "pregunta-3",  "Pregunta 3 de 6",           "noindex"),
            ("p4.html",         "pregunta-4",  "Pregunta 4 de 6",           "noindex"),
            ("p5.html",         "pregunta-5",  "Pregunta 5 de 6",           "noindex"),
            ("p6.html",         "pregunta-6",  "Pregunta 6 de 6",           "noindex"),
            ("calculando.html", "calculando",  "Calculando tu animal",      "noindex"),
            ("resultado.html",  "resultado",   "El animal que eres",        "index"),
        ],
    },
}

# Kadence postmeta (CLAUDE.md 6.5). Os nomes variam por versao; confirme na
# instalacao. Estes sao os mais comuns no Kadence atual.
KADENCE_META = {
    "_kad_post_layout": "fullwidth",
    "_kad_post_content_style": "unboxed",
    "_kad_post_title": "false",  # desabilita o titulo da pagina (evita H1 duplicado)
    "_kad_post_sidebar_id": "disabled",
}

HEADERS = {
    # User-Agent "de navegador" ajuda a evitar bloqueio por WAF/Cloudflare (403).
    "User-Agent": "Mozilla/5.0 (FunnelPublisher; +https://gnsseo.com)",
    "Accept": "application/json",
}


def to_fragment(html: str) -> str:
    """Extrai o fragmento a publicar (CLAUDE.md 5.1, com ajuste):
      - <style> do <head>
      - TODOS os <script> do <head>  (importante: estes funis definem
        window.dataLayer + czTrack() num <script data-cfasync="false"> no
        head; descartar isso quebra o tracking cz_* e as chamadas no body.
        Tambem preserva o JSON-LD de FAQ.)
      - todo o inner HTML do <body> (wrap + scripts)
    Descarta doctype/html/title/meta."""
    soup = BeautifulSoup(html, "html.parser")
    head_parts = []
    if soup.head:
        for el in soup.head.find_all(["style", "script"], recursive=False):
            head_parts.append(str(el))
    body_html = soup.body.decode_contents() if soup.body else html
    return "\n".join(head_parts) + "\n" + body_html


def request_with_retry(method, url, *, auth, session, **kw):
    """Faz a requisicao com backoff exponencial (2,4,8,16s) so para erros de rede."""
    delay = 2
    last_exc = None
    for attempt in range(5):
        try:
            r = session.request(method, url, auth=auth, timeout=30, **kw)
            return r
        except requests.exceptions.RequestException as exc:  # erro de rede
            last_exc = exc
            if attempt == 4:
                break
            print(f"  ! rede falhou ({exc}); retry em {delay}s", file=sys.stderr)
            time.sleep(delay)
            delay *= 2
    raise last_exc


def find_page_by_slug(session, api, auth, slug, parent):
    """Retorna o id de uma pagina existente com o mesmo slug+parent, ou None."""
    r = request_with_retry("GET", api, auth=auth, session=session,
                           params={"slug": slug, "parent": parent, "status": "publish,draft"})
    if r.ok and isinstance(r.json(), list):
        for p in r.json():
            if p.get("slug") == slug:
                return p["id"]
    return None


def publish_page(session, api, auth, *, slug, title, content, parent, dry_run):
    """Cria (ou atualiza, se ja existir) a pagina. Retorna o id."""
    existing = find_page_by_slug(session, api, auth, slug, parent)
    payload = {
        "title": title,
        "slug": slug,
        "content": content,
        "status": "publish",
        "parent": parent,
    }
    if dry_run:
        action = "ATUALIZARIA" if existing else "CRIARIA"
        print(f"  [dry-run] {action} '{slug}' (parent={parent}, {len(content)} bytes)")
        return existing or -1

    if existing:
        r = request_with_retry("POST", f"{api}/{existing}", auth=auth,
                               session=session, json=payload)
    else:
        r = request_with_retry("POST", api, auth=auth, session=session, json=payload)
    if not r.ok:
        raise RuntimeError(f"falha ao publicar '{slug}': HTTP {r.status_code} {r.text[:300]}")
    return r.json()["id"]


def set_meta(session, api, auth, page_id, meta: dict, dry_run):
    """Define postmeta (Rank Math robots + Kadence layout) via REST meta.
    Requer que as metakeys estejam registradas para REST (Rank Math costuma estar)."""
    if dry_run or page_id < 0:
        print(f"  [dry-run] setMeta page={page_id}: {list(meta)}")
        return
    r = request_with_retry("POST", f"{api}/{page_id}", auth=auth, session=session,
                           json={"meta": meta})
    if not r.ok:
        print(f"  ! aviso: nao consegui setar meta em {page_id} "
              f"(HTTP {r.status_code}). Defina manualmente ou via WP-CLI. "
              f"Resp: {r.text[:200]}", file=sys.stderr)


def validate_scripts(session, site, slug_path):
    """Abre o frontend e confirma que os <script data-cfasync="false"> sobreviveram
    ao stripping (CLAUDE.md 6.2)."""
    url = f"{site}/{slug_path}/"
    try:
        r = session.get(url, headers=HEADERS, timeout=30)
    except requests.exceptions.RequestException as exc:
        print(f"  ! nao consegui validar {url}: {exc}", file=sys.stderr)
        return
    ok = 'data-cfasync="false"' in r.text or "data-cfasync='false'" in r.text
    flag = "OK" if ok else "FALHOU -> scripts STRIPPADOS! verifique unfiltered_html"
    print(f"  validacao scripts {url}: {flag}")


def main():
    ap = argparse.ArgumentParser(description="Publica um funil de quiz no WordPress.")
    ap.add_argument("--funnel", required=True, choices=list(FUNNELS),
                    help="qual funil publicar")
    ap.add_argument("--dir", required=True, help="pasta com os 9 HTML do funil")
    ap.add_argument("--dry-run", action="store_true",
                    help="nao publica; so mostra o que faria")
    args = ap.parse_args()

    cfg = FUNNELS[args.funnel]
    site = cfg["site"]
    api = f"{site}/wp-json/wp/v2/pages"

    user = os.environ.get("WP_USER")
    app_pass = os.environ.get("WP_APP_PASS")
    if not args.dry_run and (not user or not app_pass):
        sys.exit("ERRO: defina WP_USER e WP_APP_PASS no ambiente (Application Password).")
    auth = (user, app_pass) if user else None

    # confere que os arquivos existem antes de comecar
    missing = [f for f, *_ in cfg["pages"] if not os.path.isfile(os.path.join(args.dir, f))]
    if missing:
        sys.exit(f"ERRO: faltam arquivos em {args.dir}: {', '.join(missing)}")

    session = requests.Session()
    session.headers.update(HEADERS)

    def robots_meta(robots):
        return {"rank_math_robots": ["noindex", "follow"] if robots == "noindex"
                else ["index", "follow"]}

    print(f"== Publicando funil '{args.funnel}' em {site} "
          f"{'(DRY-RUN)' if args.dry_run else ''} ==")

    # 1) hub primeiro (parent=0) para obter o id (CLAUDE.md 5)
    hub_file, hub_slug, hub_title, hub_robots = cfg["pages"][0]
    hub_content = to_fragment(open(os.path.join(args.dir, hub_file), encoding="utf-8").read())
    print(f"- hub: {hub_slug}")
    hub_id = publish_page(session, api, auth, slug=hub_slug, title=hub_title,
                          content=hub_content, parent=0, dry_run=args.dry_run)
    set_meta(session, api, auth, hub_id,
             {**robots_meta(hub_robots), **KADENCE_META}, args.dry_run)

    # 2) filhas com parent = hub_id
    for f, slug, title, robots in cfg["pages"][1:]:
        print(f"- filha: {slug}")
        content = to_fragment(open(os.path.join(args.dir, f), encoding="utf-8").read())
        pid = publish_page(session, api, auth, slug=slug, title=title,
                           content=content, parent=hub_id, dry_run=args.dry_run)
        set_meta(session, api, auth, pid,
                 {**robots_meta(robots), **KADENCE_META}, args.dry_run)

    # 3) validacao de scripts no frontend (CLAUDE.md 6.2 / secao 9)
    if not args.dry_run:
        print("== Validando frontend (scripts nao strippados) ==")
        validate_scripts(session, site, hub_slug)
        for _, slug, _, _ in cfg["pages"][1:]:
            validate_scripts(session, site, f"{hub_slug}/{slug}")

    print("== Concluido. Rode o checklist da secao 9 do CLAUDE.md em desktop e mobile. ==")


if __name__ == "__main__":
    main()
