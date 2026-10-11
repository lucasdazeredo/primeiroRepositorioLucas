// Cálculo do valor estimado de uma sessão. Puro, sem I/O, para dar pra testar.
//
// valor = Σ impressões do bloco × eCPM do bloco / 1000, vezes o fator de
// calibração da campanha (receita real do GAM ÷ receita estimada, calculado
// todo dia em /admin/calibration).

// "/22000000,123/es.gnsseo.com_interstitial_1" -> "es.gnsseo.com_interstitial_1",
// o mesmo nome que o relatório do GAM/Publeno usa na dimensão de bloco.
export function unitKey(adUnitPath) {
  const parts = String(adUnitPath || '').split('/').filter(Boolean);
  return (parts[parts.length - 1] || '').toLowerCase();
}

// ecpmTable: Map "bloco|país" -> eCPM em USD. País "*" vale para qualquer país.
export function lookupEcpm(ecpmTable, unit, country, fallback) {
  const c = (country || '').toUpperCase();
  return ecpmTable.get(`${unit}|${c}`) ?? ecpmTable.get(`${unit}|*`) ?? fallback;
}

// units: [{ ad_unit, imps }] da sessão. Retorna USD com 4 casas.
export function sessionValue(units, { ecpmTable, country, factor = 1, defaultEcpm = 0 }) {
  let total = 0;
  for (const u of units) {
    total += (u.imps * lookupEcpm(ecpmTable, u.ad_unit, country, defaultEcpm)) / 1000;
  }
  return Math.round(total * factor * 10000) / 10000;
}

// Fator = receita real ÷ estimada, preso numa faixa para um dia ruim de dados
// (GAM atrasado, campanha com 3 sessões) não zerar nem multiplicar os lances.
export function calibrationFactor(realRevenue, estimatedRevenue, { min = 0.25, max = 4 } = {}) {
  if (!(estimatedRevenue > 0) || !(realRevenue >= 0)) return null;
  return Math.min(max, Math.max(min, realRevenue / estimatedRevenue));
}

// Data (YYYY-MM-DD) de um timestamp no fuso do relatório do GAM.
export function reportDate(ms, tzOffsetMin) {
  return new Date(ms + tzOffsetMin * 60000).toISOString().slice(0, 10);
}
