// Envio de conversões offline para o Google Ads pela Data Manager API.
// Desde 15/06/2026 o Google bloqueia integrações novas no
// UploadClickConversions da API do Google Ads; o caminho atual é events:ingest.
// https://developers.google.com/data-manager/api/devguides/events/google-ads/offline/send-events

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const INGEST_URL = 'https://datamanager.googleapis.com/v1/events:ingest';
export const MAX_EVENTS_PER_REQUEST = 2000;

let cachedToken = { value: '', expiresAt: 0 };

// OAuth com refresh token (escopo https://www.googleapis.com/auth/datamanager).
export async function accessToken(env) {
  if (cachedToken.value && Date.now() < cachedToken.expiresAt - 60000) return cachedToken.value;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cachedToken.value;
}

// Uma sessão = uma conversão. transactionId = sid, então reenviar a mesma
// sessão (retry depois de timeout) não duplica a conversão.
export function buildEvent(session, valueUsd) {
  const adIdentifiers = session.gclid ? { gclid: session.gclid }
    : session.gbraid ? { gbraid: session.gbraid }
    : { wbraid: session.wbraid };
  return {
    adIdentifiers,
    conversionValue: valueUsd,
    currency: 'USD',
    eventTimestamp: new Date(session.last_ts).toISOString(),
    transactionId: session.sid,
    eventSource: 'WEB',
  };
}

// dest: { customerId, loginCustomerId?, conversionActionId }
export function buildRequest(dest, events, { validateOnly = false, consent } = {}) {
  const destination = {
    operatingAccount: { accountType: 'GOOGLE_ADS', accountId: String(dest.customerId).replace(/-/g, '') },
    productDestinationId: String(dest.conversionActionId),
  };
  if (dest.loginCustomerId) {
    destination.loginAccount = { accountType: 'GOOGLE_ADS', accountId: String(dest.loginCustomerId).replace(/-/g, '') };
  }
  const body = { destinations: [destination], events, validateOnly };
  if (consent) body.consent = { adUserData: consent, adPersonalization: consent };
  return body;
}

export async function ingest(env, dest, events, opts) {
  const token = await accessToken(env);
  const res = await fetch(INGEST_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(buildRequest(dest, events, opts)),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false, status: res.status, error: text.slice(0, 1000) };
  let json = {};
  try { json = JSON.parse(text); } catch (e) {}
  return { ok: true, status: res.status, requestId: json.requestId || '', warnings: json.fieldWarnings || [] };
}
