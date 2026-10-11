// node --test (Node 22+, usa node:sqlite como D1 de mentira).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import worker, { upload } from '../src/index.js';
import { unitKey, sessionValue, calibrationFactor, reportDate } from '../src/value.js';
import { buildEvent, buildRequest } from '../src/datamanager.js';

// Cloudflare tem crypto.subtle.timingSafeEqual; o Node não.
if (!crypto.subtle.timingSafeEqual) {
  crypto.subtle.timingSafeEqual = (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    _exec: () => db.prepare(sql).run(...args),
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec('BEGIN');
      try { stmts.forEach((s) => s._exec()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

let env, ingestCalls;
const SID_A = '11111111-1111-4111-8111-111111111111';
const SID_B = '22222222-2222-4222-8222-222222222222';
const ORIGIN = 'https://es.gnsseo.com';

beforeEach(() => {
  env = {
    DB: fakeD1(),
    ALLOWED_HOSTS: 'es.gnsseo.com',
    ADMIN_TOKEN: 'segredo',
    DESTINATIONS: JSON.stringify({ '*': { customerId: '123-456-7890', loginCustomerId: '999', conversionActionId: '555' } }),
    GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 'r',
  };
  ingestCalls = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('oauth2')) {
      return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    }
    const body = JSON.parse(init.body);
    ingestCalls.push(body);
    // Simula a API recusando o lote que tiver gclid "ruim".
    if (body.events.some((e) => e.adIdentifiers.gclid === 'ruim')) {
      return new Response('{"error":{"code":400}}', { status: 400 });
    }
    return new Response(JSON.stringify({ requestId: 'req-1' }));
  };
});

function beacon(body, origin = ORIGIN) {
  return worker.fetch(new Request('https://t.example.com/e', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'text/plain' }, body: JSON.stringify(body),
  }), env);
}

function admin(path, body) {
  return worker.fetch(new Request(`https://t.example.com${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer segredo' },
    body: body ? JSON.stringify(body) : undefined,
  }), env);
}

function ageSessions() {
  env.DB.raw.prepare('UPDATE sessions SET first_ts = first_ts - 3600000, last_ts = last_ts - 3600000').run();
}

test('unitKey usa o último segmento do caminho do GPT', () => {
  assert.equal(unitKey('/22000000,123/es.gnsseo.com_Interstitial_1'), 'es.gnsseo.com_interstitial_1');
  assert.equal(unitKey(''), '');
});

test('sessionValue soma impressões × eCPM e aplica o fator', () => {
  const ecpmTable = new Map([['a|MX', 60], ['a|*', 40], ['b|*', 20]]);
  const units = [{ ad_unit: 'a', imps: 2 }, { ad_unit: 'b', imps: 1 }, { ad_unit: 'c', imps: 3 }];
  assert.equal(sessionValue(units, { ecpmTable, country: 'MX', defaultEcpm: 10 }), 0.17);
  assert.equal(sessionValue(units, { ecpmTable, country: 'CO', defaultEcpm: 0, factor: 0.5 }), 0.05);
});

test('calibrationFactor fica entre 0,25 e 4 e ignora estimativa zero', () => {
  assert.equal(calibrationFactor(90, 100), 0.9);
  assert.equal(calibrationFactor(1000, 10), 4);
  assert.equal(calibrationFactor(1, 100), 0.25);
  assert.equal(calibrationFactor(10, 0), null);
});

test('reportDate converte para o fuso de São Paulo', () => {
  assert.equal(reportDate(Date.parse('2026-10-11T02:00:00Z'), -180), '2026-10-10');
});

test('buildEvent/buildRequest seguem o formato da Data Manager API', () => {
  const ev = buildEvent({ sid: SID_A, gbraid: 'gb', last_ts: Date.parse('2026-10-11T12:00:00Z') }, 0.5);
  assert.deepEqual(ev, {
    adIdentifiers: { gbraid: 'gb' }, conversionValue: 0.5, currency: 'USD',
    eventTimestamp: '2026-10-11T12:00:00.000Z', transactionId: SID_A, eventSource: 'WEB',
  });
  const req = buildRequest({ customerId: '123-456-7890', loginCustomerId: '999', conversionActionId: 555 }, [ev]);
  assert.equal(req.destinations[0].operatingAccount.accountId, '1234567890');
  assert.equal(req.destinations[0].loginAccount.accountId, '999');
  assert.equal(req.destinations[0].productDestinationId, '555');
  assert.equal(req.consent, undefined);
});

test('coleta recusa origem fora da lista', async () => {
  const res = await beacon({ sid: SID_A, ev: [] }, 'https://outro.com');
  assert.equal(res.status, 403);
});

test('fluxo completo: coleta, eCPM, envio e calibração', async () => {
  // Sessão A: clique pago, 2 pageviews, interstitial + display.
  let res = await beacon({
    sid: SID_A, attr: { gclid: 'g-a', utm_campaign: '24259147616' },
    ev: [{ t: 'pv' }, { t: 'imp', u: '/1,2/es.gnsseo.com_interstitial_1' }, { t: 'view', u: '/1,2/es.gnsseo.com_interstitial_1' }],
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  // Segunda batida da mesma sessão chega sem atribuição (não pode apagar a primeira).
  await beacon({ sid: SID_A, attr: {}, ev: [{ t: 'pv' }, { t: 'imp', u: '/1,2/es.gnsseo.com_display_1' }] });
  // Sessão B: sem clique pago.
  await beacon({ sid: SID_B, attr: { utm_source: 'facebook' }, ev: [{ t: 'pv' }, { t: 'imp', u: '/1/es.gnsseo.com_display_1' }] });

  const row = env.DB.raw.prepare('SELECT * FROM sessions WHERE sid = ?').get(SID_A);
  assert.equal(row.gclid, 'g-a');
  assert.equal(row.utm_campaign, '24259147616');
  assert.equal(row.pageviews, 2);
  assert.equal(row.imps, 2);
  assert.equal(row.viewable, 1);

  res = await admin('/admin/ecpm', { rows: [
    { ad_unit: 'es.gnsseo.com_interstitial_1', ecpm: '64.4' },
    { ad_unit: 'es.gnsseo.com_display_1', ecpm: 17.6 },
  ] });
  assert.deepEqual(await res.json(), { loaded: 2 });

  // Sessão ainda aberta (< 30 min): nada sai.
  assert.equal((await upload(env)).sent, 0);

  ageSessions();
  const summary = await upload(env);
  assert.equal(summary.sent, 1);
  assert.equal(summary.skipped, 1); // sessão B, sem gclid
  assert.equal(ingestCalls.length, 1);
  const ev = ingestCalls[0].events[0];
  assert.equal(ev.adIdentifiers.gclid, 'g-a');
  assert.equal(ev.conversionValue, 0.082); // (64.4 + 17.6) / 1000
  assert.equal(ev.transactionId, SID_A);

  const sent = env.DB.raw.prepare('SELECT status, value_usd, request_id FROM sessions WHERE sid = ?').get(SID_A);
  assert.deepEqual({ ...sent }, { status: 'sent', value_usd: 0.082, request_id: 'req-1' });

  // Não reenvia.
  assert.equal((await upload(env)).sent, 0);

  // Calibração: GAM diz que a campanha rendeu metade do estimado.
  const date = reportDate(row.first_ts - 3600000, -180);
  res = await admin('/admin/calibration', { date, campaigns: [{ value: '24259147616', revenue: 0.041 }] });
  const cal = await res.json();
  assert.equal(cal.campaigns[0].factor, null); // abaixo do mínimo de US$ 5: mantém o fator anterior

  env.MIN_CALIBRATION_USD = '0.01';
  res = await admin('/admin/calibration', { date, campaigns: [{ value: '24259147616', revenue: 0.041 }] });
  assert.equal((await res.json()).campaigns[0].factor, 0.5);

  res = await admin(`/admin/report?date=${date}`);
  const rep = await res.json();
  const camp = rep.campaigns.find((c) => c.utm_campaign === '24259147616');
  assert.equal(camp.sent, 1);
  assert.equal(camp.factor, 0.5);
});

test('lote com uma sessão inválida: divide e envia as boas', async () => {
  const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'];
  const gclids = ['ok1', 'ruim', 'ok2'];
  for (let i = 0; i < 3; i++) {
    await beacon({ sid: ids[i], attr: { gclid: gclids[i] }, ev: [{ t: 'imp', u: '/1/x' }] });
  }
  env.DEFAULT_ECPM_USD = '10';
  ageSessions();
  const summary = await upload(env);
  assert.equal(summary.sent, 2);
  assert.equal(summary.errors, 1);
  const bad = env.DB.raw.prepare('SELECT status FROM sessions WHERE gclid = ?').get('ruim');
  assert.equal(bad.status, 'error');
});

test('admin exige token', async () => {
  const res = await worker.fetch(new Request('https://t.example.com/admin/report'), env);
  assert.equal(res.status, 401);
});
