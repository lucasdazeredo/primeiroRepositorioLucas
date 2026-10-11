// Worker do arb-tracker (Cloudflare Workers + D1).
//
//   POST /e                   coleta do arb-tracker.js (pageviews e impressões)
//   POST /admin/ecpm          carrega eCPM por bloco (relatório do GAM)
//   POST /admin/calibration   receita real por campanha de um dia -> fator
//   GET  /admin/report        resumo por campanha de um dia
//   POST /admin/upload        roda o envio agora (?dry=1 = validateOnly)
//   cron                      envia sessões encerradas ao Google Ads
import { unitKey, lookupEcpm, sessionValue, calibrationFactor, reportDate } from './value.js';
import { buildEvent, ingest, MAX_EVENTS_PER_REQUEST } from './datamanager.js';

const SESSION_IDLE_MS = 30 * 60 * 1000;
const DAY_MS = 86400000;
const MAX_BODY = 32 * 1024;
const MAX_EVENTS = 300;
const MAX_ATTEMPTS = 5;
const SID_RX = /^[0-9a-f-]{36}$/i;
const ATTR_KEYS = ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Rodando como rota no próprio site (es.gnsseo.com/arbt/*), o prefixo sai.
    const path = url.pathname.replace(/^\/arbt(?=\/)/, '');
    try {
      if (path === '/e') return await collect(request, env);
      if (path.startsWith('/admin/')) {
        if (!(await isAdmin(request, env))) return json({ error: 'unauthorized' }, 401);
        if (path === '/admin/ecpm' && request.method === 'POST') return await loadEcpm(request, env);
        if (path === '/admin/calibration' && request.method === 'POST') return await calibrate(request, env);
        if (path === '/admin/report') return await report(url, env);
        if (path === '/admin/upload' && request.method === 'POST') {
          return json(await upload(env, { validateOnly: url.searchParams.get('dry') === '1' }));
        }
      }
      return new Response('not found', { status: 404 });
    } catch (err) {
      console.error(err);
      return json({ error: String(err.message || err) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      console.log(JSON.stringify(await upload(env)));
      const d = new Date(event.scheduledTime);
      if (d.getUTCHours() === 6 && d.getUTCMinutes() < 10) await purge(env);
    })());
  },
};

// ---------- coleta ----------

function allowedHosts(env) {
  return String(env.ALLOWED_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

async function collect(request, env) {
  const origin = request.headers.get('Origin') || '';
  let originHost = '';
  try { originHost = new URL(origin).hostname.toLowerCase(); } catch (e) {}
  if (!allowedHosts(env).includes(originHost)) return new Response(null, { status: 403 });
  const cors = corsHeaders(origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: cors });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413, headers: cors });
  let body;
  try { body = JSON.parse(raw); } catch (e) { return new Response(null, { status: 400, headers: cors }); }
  if (!body || !SID_RX.test(body.sid || '') || !Array.isArray(body.ev)) {
    return new Response(null, { status: 400, headers: cors });
  }

  let pageviews = 0, imps = 0, viewable = 0;
  const units = new Map(); // ad_unit -> { imps, viewable }
  for (const ev of body.ev.slice(0, MAX_EVENTS)) {
    if (ev.t === 'pv') { pageviews++; continue; }
    if (ev.t !== 'imp' && ev.t !== 'view') continue;
    const key = unitKey(ev.u);
    if (!key) continue;
    const u = units.get(key) || { imps: 0, viewable: 0 };
    if (ev.t === 'imp') { u.imps++; imps++; } else { u.viewable++; viewable++; }
    units.set(key, u);
  }

  const attr = {};
  for (const k of ATTR_KEYS) {
    const v = body.attr && body.attr[k];
    attr[k] = typeof v === 'string' && v ? v.slice(0, 300) : null;
  }
  const now = Date.now();
  const ua = request.headers.get('User-Agent') || '';
  const device = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'desktop';
  const country = (request.cf && request.cf.country) || null;

  // A atribuição da primeira batida vale para a sessão inteira (COALESCE).
  const stmts = [env.DB.prepare(
    `INSERT INTO sessions (sid, host, gclid, gbraid, wbraid, utm_source, utm_medium, utm_campaign,
       utm_content, utm_term, country, device, first_ts, last_ts, pageviews, imps, viewable)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14, ?15, ?16)
     ON CONFLICT(sid) DO UPDATE SET
       last_ts = excluded.last_ts,
       pageviews = pageviews + excluded.pageviews,
       imps = imps + excluded.imps,
       viewable = viewable + excluded.viewable,
       gclid = COALESCE(gclid, excluded.gclid),
       gbraid = COALESCE(gbraid, excluded.gbraid),
       wbraid = COALESCE(wbraid, excluded.wbraid),
       utm_source = COALESCE(utm_source, excluded.utm_source),
       utm_medium = COALESCE(utm_medium, excluded.utm_medium),
       utm_campaign = COALESCE(utm_campaign, excluded.utm_campaign),
       utm_content = COALESCE(utm_content, excluded.utm_content),
       utm_term = COALESCE(utm_term, excluded.utm_term)`
  ).bind(body.sid, originHost, attr.gclid, attr.gbraid, attr.wbraid, attr.utm_source, attr.utm_medium,
    attr.utm_campaign, attr.utm_content, attr.utm_term, country, device, now, pageviews, imps, viewable)];

  for (const [key, u] of units) {
    stmts.push(env.DB.prepare(
      `INSERT INTO session_units (sid, ad_unit, imps, viewable) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(sid, ad_unit) DO UPDATE SET imps = imps + excluded.imps, viewable = viewable + excluded.viewable`
    ).bind(body.sid, key, u.imps, u.viewable));
  }
  await env.DB.batch(stmts);
  return new Response(null, { status: 204, headers: cors });
}

// ---------- envio ao Google Ads ----------

async function loadEcpmTable(env) {
  const { results } = await env.DB.prepare('SELECT ad_unit, country, ecpm FROM ecpm').all();
  return new Map(results.map((r) => [`${r.ad_unit}|${r.country}`, r.ecpm]));
}

async function loadFactors(env) {
  const { results } = await env.DB.prepare('SELECT utm_campaign, factor FROM campaign_factor').all();
  return new Map(results.map((r) => [r.utm_campaign, r.factor]));
}

// DESTINATIONS: {"es.gnsseo.com": {"customerId": "...", "loginCustomerId": "...",
// "conversionActionId": "..."}, "*": {...}} — cada site pode ter conta própria.
function destinationFor(env, host) {
  const map = typeof env.DESTINATIONS === 'string' ? JSON.parse(env.DESTINATIONS) : env.DESTINATIONS || {};
  return map[host] ? [host, map[host]] : map['*'] ? ['*', map['*']] : [null, null];
}

async function unitsBySid(env, sids) {
  const out = new Map();
  for (let i = 0; i < sids.length; i += 90) { // D1: até 100 parâmetros por query
    const chunk = sids.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT sid, ad_unit, imps FROM session_units WHERE sid IN (${chunk.map(() => '?').join(',')})`
    ).bind(...chunk).all();
    for (const r of results) {
      if (!out.has(r.sid)) out.set(r.sid, []);
      out.get(r.sid).push(r);
    }
  }
  return out;
}

async function runBatched(env, stmts) {
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
}

export async function upload(env, { validateOnly = false } = {}) {
  const cutoff = Date.now() - SESSION_IDLE_MS;
  const summary = { sent: 0, skipped: 0, errors: 0, retry: 0, validateOnly };

  // Sessão encerrada sem clique pago não tem o que enviar.
  if (!validateOnly) {
    const r = await env.DB.prepare(
      `UPDATE sessions SET status = 'skipped' WHERE status = 'open' AND last_ts < ?1
         AND gclid IS NULL AND gbraid IS NULL AND wbraid IS NULL`
    ).bind(cutoff).run();
    summary.skipped += r.meta.changes || 0;
  }

  const { results: sessions } = await env.DB.prepare(
    `SELECT * FROM sessions WHERE status = 'open' AND last_ts < ?1
       AND (gclid IS NOT NULL OR gbraid IS NOT NULL OR wbraid IS NOT NULL)
     ORDER BY last_ts LIMIT ?2`
  ).bind(cutoff, MAX_EVENTS_PER_REQUEST).all();
  if (!sessions.length) return summary;

  const [ecpmTable, factors, units] = await Promise.all([
    loadEcpmTable(env), loadFactors(env), unitsBySid(env, sessions.map((s) => s.sid)),
  ]);
  const defaultEcpm = Number(env.DEFAULT_ECPM_USD || 0);
  const minValue = Number(env.MIN_VALUE_USD || 0.0001);
  const consent = env.CONSENT || undefined;
  const marks = [];
  const groups = new Map(); // destino -> [{ session, value }]

  for (const s of sessions) {
    const value = sessionValue(units.get(s.sid) || [], {
      ecpmTable, country: s.country, defaultEcpm, factor: factors.get(s.utm_campaign) ?? 1,
    });
    const [destKey, dest] = destinationFor(env, s.host);
    if (value < minValue || !dest) {
      // Clique que não gerou impressão (ou site sem conta configurada).
      marks.push(env.DB.prepare(`UPDATE sessions SET status = 'skipped', value_usd = ?2, last_error = ?3 WHERE sid = ?1`)
        .bind(s.sid, value, dest ? null : 'sem destino'));
      summary.skipped++;
      continue;
    }
    if (!groups.has(destKey)) groups.set(destKey, { dest, items: [] });
    groups.get(destKey).items.push({ session: s, value });
  }

  // Num 400 o lote inteiro volta; divide ao meio até isolar a sessão ruim.
  async function send(dest, items, depth) {
    const res = await ingest(env, dest, items.map((it) => buildEvent(it.session, it.value)), { validateOnly, consent });
    if (res.ok) {
      summary.sent += items.length;
      if (validateOnly) return;
      const now = Date.now();
      for (const it of items) {
        marks.push(env.DB.prepare(
          `UPDATE sessions SET status = 'sent', value_usd = ?2, sent_at = ?3, request_id = ?4, last_error = NULL WHERE sid = ?1`
        ).bind(it.session.sid, it.value, now, res.requestId));
      }
      return;
    }
    if (res.status === 400 && items.length > 1 && depth < 12) {
      const mid = Math.ceil(items.length / 2);
      await send(dest, items.slice(0, mid), depth + 1);
      await send(dest, items.slice(mid), depth + 1);
      return;
    }
    console.error(`ingest ${res.status}: ${res.error}`);
    if (validateOnly) { summary.errors += items.length; return; }
    // 400 numa sessão só = dado inválido, não adianta repetir; o resto tenta de novo.
    const permanent = res.status === 400;
    for (const it of items) {
      const giveUp = permanent || it.session.attempts + 1 >= MAX_ATTEMPTS;
      if (giveUp) summary.errors++; else summary.retry++;
      marks.push(env.DB.prepare(
        `UPDATE sessions SET attempts = attempts + 1, status = ?2, last_error = ?3 WHERE sid = ?1`
      ).bind(it.session.sid, giveUp ? 'error' : 'open', `${res.status}: ${res.error}`.slice(0, 500)));
    }
  }

  for (const { dest, items } of groups.values()) {
    for (let i = 0; i < items.length; i += MAX_EVENTS_PER_REQUEST) {
      await send(dest, items.slice(i, i + MAX_EVENTS_PER_REQUEST), 0);
    }
  }
  if (!validateOnly) await runBatched(env, marks);
  return summary;
}

async function purge(env) {
  const before = Date.now() - Number(env.RETENTION_DAYS || 95) * DAY_MS;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM session_units WHERE sid IN (SELECT sid FROM sessions WHERE first_ts < ?1)').bind(before),
    env.DB.prepare('DELETE FROM sessions WHERE first_ts < ?1').bind(before),
  ]);
}

// ---------- admin ----------

async function isAdmin(request, env) {
  const got = new TextEncoder().encode(request.headers.get('Authorization') || '');
  const want = new TextEncoder().encode(`Bearer ${env.ADMIN_TOKEN || ''}`);
  if (!env.ADMIN_TOKEN || got.byteLength !== want.byteLength) return false;
  return crypto.subtle.timingSafeEqual(got, want);
}

// { rows: [{ ad_unit, country?, ecpm }] } — aceita direto as linhas do relatório
// do GAM/Publeno por bloco (ad_unit + ecpm, números como string ou não).
async function loadEcpm(request, env) {
  const { rows = [] } = await request.json();
  const now = Date.now();
  const stmts = [];
  for (const r of rows) {
    const unit = unitKey(r.ad_unit || r.adUnit);
    const ecpm = Number(r.ecpm);
    if (!unit || !Number.isFinite(ecpm) || ecpm < 0) continue;
    stmts.push(env.DB.prepare(
      `INSERT INTO ecpm (ad_unit, country, ecpm, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(ad_unit, country) DO UPDATE SET ecpm = excluded.ecpm, updated_at = excluded.updated_at`
    ).bind(unit, String(r.country || '*').toUpperCase(), ecpm, now));
  }
  await runBatched(env, stmts);
  return json({ loaded: stmts.length });
}

function dayRange(date, tzOffsetMin) {
  const start = Date.parse(`${date}T00:00:00Z`) - tzOffsetMin * 60000;
  return [start, start + DAY_MS];
}

// Receita estimada (sem fator) das sessões de uma campanha num dia.
async function estimatedRevenue(env, campaign, date, ecpmTable) {
  const [start, end] = dayRange(date, Number(env.REPORT_TZ_OFFSET_MIN ?? -180));
  const { results } = await env.DB.prepare(
    `SELECT su.ad_unit, s.country, SUM(su.imps) AS imps
       FROM session_units su JOIN sessions s ON s.sid = su.sid
      WHERE s.utm_campaign = ?1 AND s.first_ts >= ?2 AND s.first_ts < ?3
      GROUP BY su.ad_unit, s.country`
  ).bind(campaign, start, end).all();
  const defaultEcpm = Number(env.DEFAULT_ECPM_USD || 0);
  let total = 0;
  for (const r of results) total += (r.imps * lookupEcpm(ecpmTable, r.ad_unit, r.country, defaultEcpm)) / 1000;
  return total;
}

// { date: "YYYY-MM-DD", campaigns: [{ utm_campaign | value, revenue }] }
// Use um dia FECHADO (ontem): a receita do GAM do dia corrente ainda muda.
async function calibrate(request, env) {
  const { date, campaigns = [] } = await request.json();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return json({ error: 'date YYYY-MM-DD obrigatório' }, 400);
  const ecpmTable = await loadEcpmTable(env);
  const minEst = Number(env.MIN_CALIBRATION_USD || 5);
  const out = [];
  const stmts = [];
  for (const c of campaigns) {
    const campaign = String(c.utm_campaign || c.value || '');
    const real = Number(c.revenue);
    if (!campaign || !Number.isFinite(real)) continue;
    const est = await estimatedRevenue(env, campaign, date, ecpmTable);
    // Pouca amostra: o fator oscilaria demais; mantém o anterior.
    const factor = est >= minEst ? calibrationFactor(real, est) : null;
    out.push({ utm_campaign: campaign, real_usd: real, est_usd: Math.round(est * 100) / 100, factor });
    if (factor == null) continue;
    stmts.push(env.DB.prepare(
      `INSERT INTO campaign_factor (utm_campaign, factor, real_usd, est_usd, report_date, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(utm_campaign) DO UPDATE SET factor = excluded.factor, real_usd = excluded.real_usd,
         est_usd = excluded.est_usd, report_date = excluded.report_date, updated_at = excluded.updated_at`
    ).bind(campaign, factor, real, est, date, Date.now()));
  }
  await runBatched(env, stmts);
  return json({ date, campaigns: out });
}

async function report(url, env) {
  const tz = Number(env.REPORT_TZ_OFFSET_MIN ?? -180);
  const date = url.searchParams.get('date') || reportDate(Date.now(), tz);
  const [start, end] = dayRange(date, tz);
  const { results } = await env.DB.prepare(
    `SELECT s.utm_campaign,
            COUNT(*) AS sessions,
            SUM(CASE WHEN s.gclid IS NOT NULL OR s.gbraid IS NOT NULL OR s.wbraid IS NOT NULL THEN 1 ELSE 0 END) AS paid_clicks,
            SUM(s.pageviews) AS pageviews,
            SUM(s.imps) AS imps,
            SUM(CASE WHEN s.status = 'sent' THEN 1 ELSE 0 END) AS sent,
            ROUND(SUM(CASE WHEN s.status = 'sent' THEN s.value_usd ELSE 0 END), 2) AS sent_value_usd,
            SUM(CASE WHEN s.status = 'error' THEN 1 ELSE 0 END) AS errors,
            f.factor
       FROM sessions s LEFT JOIN campaign_factor f ON f.utm_campaign = s.utm_campaign
      WHERE s.first_ts >= ?1 AND s.first_ts < ?2
      GROUP BY s.utm_campaign
      ORDER BY sent_value_usd DESC`
  ).bind(start, end).all();
  return json({ date, campaigns: results });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
