/* arb-tracker — captura de clique do Google Ads + impressões de anúncio por sessão.
   Inline no <head>, DEPOIS do script arbflow-utm (que restaura gclid/UTMs na URL
   quando um trigger do wrapper navega sem eles) e antes do gpt.js.

   O que faz:
   1. Lê gclid/gbraid/wbraid e UTMs da URL (ou do que guardou na sessão).
   2. Mantém um id de sessão (cookie de 30 min, renovado a cada pageview).
   3. Escuta os eventos do GPT (todo slot da página, inclusive os do client da
      MCM): slotRenderEnded preenchido = impressão, impressionViewable = visível.
   4. Manda tudo em lote para o Worker (/e) via sendBeacon.
   O valor em dinheiro NÃO é calculado aqui: o Worker multiplica as impressões
   pelo eCPM de cada bloco, que vem do relatório do GAM. */
(function () {
  'use strict';

  var ENDPOINT = (window.ARBT_ENDPOINT || '').replace(/\/$/, '') + '/e';
  var SESSION_MIN = 30;
  var FLUSH_MS = 10000;
  var STORE_KEY = 'arbt_attr_v1';
  var CLICK_KEYS = ['gclid', 'gbraid', 'wbraid'];
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  if (!window.ARBT_ENDPOINT || !navigator.sendBeacon) return;

  function getCookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function setCookie(name, value, minutes) {
    document.cookie = name + '=' + encodeURIComponent(value) +
      '; max-age=' + (minutes * 60) + '; path=/; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '');
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  // ---------- atribuição ----------
  // Mesma heurística do arbflow-utm: utm_campaign "0"/vazio ou utm_content do
  // wrapper (quiz/wdript) é o trigger navegando, não uma campanha nova.
  function fromUrl() {
    var p = new URLSearchParams(location.search), o = {}, any = false;
    CLICK_KEYS.concat(UTM_KEYS).forEach(function (k) {
      var v = p.get(k);
      if (v) { o[k] = v.slice(0, 300); any = true; }
    });
    if (!any) return null;
    var hijack = o.utm_campaign === '0' || /^(quiz|wdript)/i.test(o.utm_content || '');
    return hijack && !o.gclid && !o.gbraid && !o.wbraid ? null : o;
  }

  function loadStored() {
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  }

  function store(o) {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) {}
  }

  var landed = fromUrl();
  var attr = landed || loadStored() || {};
  if (landed) store(landed);

  // ---------- sessão ----------
  // Clique novo (gclid diferente do da sessão) abre sessão nova: cada clique
  // pago vira uma conversão própria no Google Ads.
  var clickId = attr.gclid || attr.gbraid || attr.wbraid || '';
  var sid = getCookie('_arbt_sid');
  if (!sid || (landed && clickId && getCookie('_arbt_click') !== clickId)) sid = uuid();
  setCookie('_arbt_sid', sid, SESSION_MIN);
  if (clickId) setCookie('_arbt_click', clickId, SESSION_MIN);

  var pv = uuid();
  var queue = [{ t: 'pv' }];

  function flush() {
    if (!queue.length) return;
    var body = {
      sid: sid,
      pv: pv,
      host: location.hostname,
      path: location.pathname.slice(0, 300),
      attr: attr,
      ev: queue.splice(0, queue.length),
    };
    // text/plain = requisição "simples": sem preflight CORS, e o sendBeacon aceita.
    navigator.sendBeacon(ENDPOINT, new Blob([JSON.stringify(body)], { type: 'text/plain' }));
  }

  // ---------- GPT ----------
  window.googletag = window.googletag || { cmd: [] };
  googletag.cmd.push(function () {
    var pubads = googletag.pubads();
    pubads.addEventListener('slotRenderEnded', function (e) {
      if (e.isEmpty) return;
      queue.push({ t: 'imp', u: e.slot.getAdUnitPath() });
    });
    pubads.addEventListener('impressionViewable', function (e) {
      queue.push({ t: 'view', u: e.slot.getAdUnitPath() });
    });
  });

  setTimeout(flush, 1500); // pageview sai cedo, mesmo se a pessoa sair rápido
  setInterval(flush, FLUSH_MS);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
})();
