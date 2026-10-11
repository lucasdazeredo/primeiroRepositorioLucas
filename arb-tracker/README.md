# arb-tracker

Mede a conversão do Google Ads em sites de arbitragem monetizados com mídia programática (GAM/MCM), sem GTM.

Cada clique pago (gclid, gbraid ou wbraid) vira uma conversão no Google Ads. O valor dela é **a receita de anúncio que aquela sessão gerou**. Com isso dá para usar *Maximizar valor da conversão* e *ROAS desejado*: o Google passa a comprar o clique que dá receita, não só o clique barato.

Usa a mesma ideia da Growth Stack (evento no navegador → servidor próprio → API), adaptada para a receita de anúncio.

```
navegador (arb-tracker.js)                 Cloudflare Worker + D1                     Google
─────────────────────────                  ──────────────────────                     ──────
gclid/UTMs da URL ──┐
GPT slotRenderEnded ├─ sendBeacon /e ──▶ sessions + session_units
GPT impressionViewable┘                       │
                                              │ cron 10 min: sessão parada há 30 min
GAM/Publeno: eCPM por bloco ─ /admin/ecpm ──▶ │ valor = Σ imps × eCPM ÷ 1000 × fator
GAM/Publeno: receita por utm_campaign ─ /admin/calibration ─▶ fator por campanha
                                              └──────────── events:ingest ──────────▶ Data Manager API
                                                                                       (conversão de clique)
```

## Por que o valor é estimado

O GPT não informa no navegador quanto cada impressão pagou. Por isso:

1. **eCPM por bloco:** o navegador conta as impressões de cada bloco (`es.gnsseo.com_interstitial_1`, `_rewarded_1`, `_display_1`…). O Worker multiplica pelo eCPM daquele bloco no relatório do GAM. Pode ser um eCPM por país.
2. **Calibração diária:** com a receita real de ontem por `utm_campaign` (o Publeno já quebra a receita por essa key-value), o Worker calcula `fator = real ÷ estimado` para cada campanha. O fator fica limitado entre 0,25 e 4 e vale para as próximas conversões dela.

A receita do Publeno já vem **depois do revshare**. Então o valor enviado ao Google é o que entra para você, e o ROAS no Google Ads é o ROAS real.

## Instalação

### 1. Google Cloud e Google Ads

1. No Google Ads, crie a ação de conversão em **Metas → Conversões → Nova ação de conversão → Importar → CRMs, arquivos ou outras fontes de dados → Acompanhar conversões de cliques** (tipo `UPLOAD_CLICKS`):
   - Valor: "usar valores diferentes para cada conversão"
   - Contagem: **Todas** (cada sessão é uma conversão)
   - Janela de clique: 30 dias
   - Anote o **ID da ação**, que é o número `ctId=` na URL da ação.
2. No Google Cloud: crie um projeto, ative a **Data Manager API** e crie um cliente OAuth do tipo *Aplicativo da Web*. Coloque `https://developers.google.com/oauthplayground` como URI de redirecionamento.
3. Gere o refresh token no [OAuth Playground](https://developers.google.com/oauthplayground):
   - na engrenagem, marque "Use your own OAuth credentials"
   - use o escopo `https://www.googleapis.com/auth/datamanager`
   - entre com um usuário que tenha acesso à conta do Google Ads
   - clique em "Exchange authorization code for tokens"

> Desde 15/06/2026 o Google bloqueia integrações **novas** no `UploadClickConversions` da API do Google Ads. Por isso o envio usa `datamanager.googleapis.com/v1/events:ingest`, que não precisa de developer token.

### 2. Worker

```bash
cd arb-tracker/worker
npx wrangler d1 create arb-tracker          # copie o database_id para o wrangler.toml
npm run db:init                             # cria as tabelas
npx wrangler secret put ADMIN_TOKEN         # uma senha longa qualquer
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GOOGLE_REFRESH_TOKEN
# edite ALLOWED_HOSTS e DESTINATIONS no wrangler.toml
npm run deploy
```

`DESTINATIONS` diz para qual conta e ação vai cada site. O gclid só é aceito pela conta que gerou o clique, então se cada site anuncia por uma conta diferente, configure cada um:

```json
{
  "es.gnsseo.com": { "customerId": "123-456-7890", "loginCustomerId": "999-999-9999", "conversionActionId": "6543210" },
  "*":             { "customerId": "111-222-3333", "loginCustomerId": "", "conversionActionId": "7654321" }
}
```

### 3. Site (WordPress)

O script precisa rodar **depois** do `arbflow-utm` (que devolve o gclid à URL quando um trigger do wrapper navega com `utm_campaign=0`) e antes do `gpt.js`. No tema filho (`functions.php`):

```php
add_action('wp_head', function () {
    $js = file_get_contents(get_stylesheet_directory() . '/assets/js/arb-tracker.js');
    echo "<script data-cfasync=\"false\">window.ARBT_ENDPOINT='https://arb-tracker.SEU-USUARIO.workers.dev';</script>\n";
    echo "<script data-cfasync=\"false\" id=\"arb-tracker\">{$js}</script>\n";
}, 2); // arbflow-utm está na prioridade 1
```

Copie `client/arb-tracker.js` para `assets/js/` do tema. Se o domínio estiver na Cloudflare, prefira a rota no próprio site, que sofre menos bloqueio de adblock: veja `routes` no `wrangler.toml` e use `ARBT_ENDPOINT='https://es.gnsseo.com/arbt'`.

### 4. eCPM e calibração (todo dia, com o dia de ontem fechado)

```bash
T=https://arb-tracker.SEU-USUARIO.workers.dev
H="Authorization: Bearer $ADMIN_TOKEN"

# eCPM por bloco (relatório GAM/Publeno por adUnit, últimos 7 dias). "country" é opcional.
curl -X POST $T/admin/ecpm -H "$H" -d '{"rows":[
  {"ad_unit":"es.gnsseo.com_interstitial_1","ecpm":64.42},
  {"ad_unit":"es.gnsseo.com_rewarded_1","ecpm":40.03},
  {"ad_unit":"es.gnsseo.com_display_1","ecpm":17.60}
]}'

# Receita real de ontem por utm_campaign (Publeno: relatório key_values, key = utm_campaign)
curl -X POST $T/admin/calibration -H "$H" -d '{"date":"2026-10-10","campaigns":[
  {"utm_campaign":"24259147616","revenue":155.30}
]}'

# Conferência do dia: sessões, cliques pagos, conversões enviadas, valor e fator
curl "$T/admin/report?date=2026-10-10" -H "$H"

# Testar o envio sem gravar nada no Google (validateOnly)
curl -X POST "$T/admin/upload?dry=1" -H "$H"
```

## Como usar no Google Ads

1. Deixe a ação nova como **secundária** por uns 7 dias. Compare o valor que ela reporta por campanha com a receita do Publeno, que deve ficar perto disso depois da calibração.
2. Quando bater, torne a ação **principal** e tire as outras de "principal". Comece com *Maximizar valor da conversão* e, depois de umas 50 conversões por campanha, defina um **ROAS desejado** um pouco acima de 100% (cobrindo imposto e custo fixo).
3. Para cortar posicionamentos ruins do Display/PMax, use a receita por `utm_content` (`campanha_posicionamento`) que o Publeno já mostra.

## Cuidados

- **Políticas:** o Google Ads reprova destinos feitos principalmente para exibir anúncios (política de *inventário valioso / arbitragem*). O GAM também pune tráfego inválido. Medir valor por impressão (não por clique no anúncio) evita otimizar para clique acidental. Ainda assim, travas que impedem o usuário de usar a página até o anúncio aparecer (o overlay `af-pl` trava clique e rolagem por até 6 s) aumentam o risco. Vale revisar.
- **Consentimento:** para tráfego do EEE ou do Reino Unido, só defina `CONSENT=CONSENT_GRANTED` se o banner garantir isso. Para México, Colômbia e Brasil, o campo pode ficar vazio.
- **Dados:** o Worker guarda gclid, UTMs, país e contagens de impressão. Nada de e-mail, nome ou IP. As sessões são apagadas após `RETENTION_DAYS`.

## Testes

```bash
cd arb-tracker/worker && npm test   # Node 22.13+ (usa node:sqlite como D1)
```
