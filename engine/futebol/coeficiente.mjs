// Ponto de partida de um clube de liga não simulada (o adversário da Champions vindo da
// Áustria, da Noruega, da Sérvia...): o coeficiente de clubes da UEFA dos últimos cinco anos.
// ρ = A + B × ln(1 + pontos), com A e B ajustados pela força que o replay dá aos clubes das 11
// ligas que também têm coeficiente (eval/futebol_backtest.mjs, "coeficiente"). Clube sem
// coeficiente fica com o degrau de estreia da competição (engine/futebol/modelo.mjs).
export const RETA = { A: -0.55, B: 0.12 };

const SEM = /\b(fc|cf|sc|ac|afc|fk|sk|nk|bk|if|ff|cd|ud|sd|rc|rcd|ssc|as|ss|us|sv|vfb|vfl|tsg|bsc|kv|krc|rsc|ogc|sl|cp|club|de|del|the|calcio|football|futebol|futbol)\b/g;
export const normalizar = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/ø/g, 'o').replace(/[^a-z0-9 ]/g, ' ').replace(SEM, ' ').replace(/\s+/g, ' ').trim();

// coef: linhas de data/futebol/coeficientes.csv; times: id da ESPN -> { nome }.
// Devolve (id) => ρ ou null.
export function coeficienteDe(coef, times, reta = RETA) {
  const porNome = new Map();
  for (const c of coef) for (const n of [c.nome, c.oficial]) if (n) porNome.set(normalizar(n), +c.pontos);
  return (id) => {
    const t = times[id];
    if (!t) return null;
    for (const n of [t.nome, t.curto]) {
      const k = normalizar(n ?? '');
      if (k && porNome.has(k)) return reta.A + reta.B * Math.log1p(porNome.get(k));
    }
    return null;
  };
}
