// Ponto de partida de um clube de liga não simulada (o adversário da Champions vindo da
// Áustria, da Noruega, da Sérvia...): o coeficiente de clubes da UEFA dos últimos cinco anos.
// ρ = A + B × ln(1 + pontos), com A e B ajustados pela força que o replay dá aos clubes das 11
// ligas que também têm coeficiente (eval/futebol_backtest.mjs, "coeficiente"). Clube sem
// coeficiente fica com o degrau de estreia da competição (engine/futebol/modelo.mjs).
export const RETA = { A: -1.014, B: 0.33 }; // 347 clubes das 11 ligas com coeficiente, força de 30/06/2026

// Nomes que a ESPN e a UEFA escrevem diferente.
const APELIDOS = {
  'bayern munich': 'bayern munchen', 'internazionale': 'inter', 'red star belgrade': 'crvena zvezda',
  'rb salzburg': 'salzburg', 'f c kobenhavn': 'kobenhavn', 'sparta prague': 'sparta praha', 'slavia prague': 'slavia praha',
  'austria vienna': 'austria wien', 'rapid vienna': 'rapid wien', 'lask linz': 'lask', 'celta vigo': 'celta',
  'zalgiris vilnius': 'zalgiris', 'vllaznia shkoder': 'vllaznia', 'valur reykjavik': 'valur', 'hb torshavn': 'hb'
};

const SEM = /\b(fc|cf|sc|ac|afc|fk|sk|nk|bk|if|ff|cd|ud|sd|rc|rcd|ssc|as|ss|us|sv|vfb|vfl|tsg|bsc|kv|krc|rsc|ogc|sl|cp|club|de|del|the|calcio|football|futebol|futbol)\b/g;
export const normalizar = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/ø/g, 'o').replace(/[^a-z0-9 ]/g, ' ').replace(SEM, ' ').replace(/\s+/g, ' ').trim();

// coef: linhas de data/futebol/coeficientes.csv; times: id da ESPN -> { nome }.
// Devolve (id) => ρ ou null.
export function coeficienteDe(coef, times, reta = RETA) {
  const porNome = new Map(), pais = new Map();
  for (const c of coef) for (const n of [c.nome, c.oficial]) if (n) { porNome.set(normalizar(n), +c.pontos); pais.set(normalizar(n), c.pais); }
  const chaves = [...porNome.keys()];
  const achar = (k) => {
    if (!k) return null;
    if (porNome.has(k)) return porNome.get(k);
    if (APELIDOS[k] && porNome.has(APELIDOS[k])) return porNome.get(APELIDOS[k]);
    // um nome contido no outro, palavra a palavra, desde que só um clube case
    const pal = k.split(' ');
    const cand = chaves.filter((c) => { const q = c.split(' '); return pal.every((w) => q.includes(w)) || q.every((w) => pal.includes(w)); });
    return cand.length === 1 ? porNome.get(cand[0]) : null;
  };
  const chaveDe = (k) => {
    if (!k) return null;
    if (porNome.has(k)) return k;
    if (APELIDOS[k] && porNome.has(APELIDOS[k])) return APELIDOS[k];
    const pal = k.split(' ');
    const cand = chaves.filter((c) => { const q = c.split(' '); return pal.every((w) => q.includes(w)) || q.every((w) => pal.includes(w)); });
    return cand.length === 1 ? cand[0] : null;
  };
  // País (código da UEFA) de um clube pelo nome, ou null.
  const paisDe = (id) => {
    const t = times[id];
    if (!t) return null;
    for (const n of [t.nome, t.curto]) { const k = chaveDe(normalizar(n ?? '')); if (k) return pais.get(k); }
    return null;
  };
  const f = (id) => {
    const t = times[id];
    if (!t) return null;
    for (const n of [t.nome, t.curto]) {
      const pts = achar(normalizar(n ?? ''));
      if (pts !== null && pts !== undefined) return reta.A + reta.B * Math.log1p(pts);
    }
    return null;
  };
  f.pais = paisDe;
  return f;
}
