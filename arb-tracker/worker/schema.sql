-- Uma linha por sessão (30 min de inatividade). Datas em epoch ms (UTC).
CREATE TABLE IF NOT EXISTS sessions (
  sid           TEXT PRIMARY KEY,
  host          TEXT NOT NULL,
  gclid         TEXT,
  gbraid        TEXT,
  wbraid        TEXT,
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  utm_content   TEXT,
  utm_term      TEXT,
  country       TEXT,
  device        TEXT,
  first_ts      INTEGER NOT NULL,
  last_ts       INTEGER NOT NULL,
  pageviews     INTEGER NOT NULL DEFAULT 0,
  imps          INTEGER NOT NULL DEFAULT 0,
  viewable      INTEGER NOT NULL DEFAULT 0,
  -- envio ao Google Ads
  status        TEXT NOT NULL DEFAULT 'open',  -- open | sent | skipped | error
  attempts      INTEGER NOT NULL DEFAULT 0,
  value_usd     REAL,
  sent_at       INTEGER,
  request_id    TEXT,
  last_error    TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_pending ON sessions (status, last_ts);
CREATE INDEX IF NOT EXISTS idx_sessions_campaign ON sessions (utm_campaign, first_ts);

-- Impressões por bloco dentro da sessão (é o que vira dinheiro).
CREATE TABLE IF NOT EXISTS session_units (
  sid       TEXT NOT NULL,
  ad_unit   TEXT NOT NULL,
  imps      INTEGER NOT NULL DEFAULT 0,
  viewable  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (sid, ad_unit)
);

-- eCPM em USD por bloco (e opcionalmente por país; "*" = qualquer país),
-- vindo do relatório do GAM.
CREATE TABLE IF NOT EXISTS ecpm (
  ad_unit     TEXT NOT NULL,
  country     TEXT NOT NULL DEFAULT '*',
  ecpm        REAL NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (ad_unit, country)
);

-- Fator de calibração por campanha: receita real do GAM ÷ receita estimada.
CREATE TABLE IF NOT EXISTS campaign_factor (
  utm_campaign  TEXT PRIMARY KEY,
  factor        REAL NOT NULL,
  real_usd      REAL NOT NULL,
  est_usd       REAL NOT NULL,
  report_date   TEXT NOT NULL,
  updated_at    INTEGER NOT NULL
);
