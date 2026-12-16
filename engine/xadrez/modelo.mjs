// Modelo de uma partida de xadrez: chance de vitória das brancas, empate e vitória das pretas
// a partir da diferença de rating FIDE, da cor e do ritmo.
//
// O Elo sozinho dá só a pontuação esperada; o trabalho do modelo é repartir essa pontuação
// entre vitória e empate. Usamos um logit ordenado em pontos de rating:
//
//   x = a · (dif + b)              dif = rating das brancas − rating das pretas, b = vantagem das brancas
//   c = c0 + c1 · (média − 2600)/100   limiar de empate, cresce com o nível (a elite empata mais)
//   P(brancas) = σ(x − c)   P(pretas) = σ(−x − c)   P(empate) = o resto
//
// Os quatro parâmetros (a, b, c0, c1) são ajustados por máxima verossimilhança em partidas de
// elite, um conjunto por ritmo (clássico, rápido, blitz). Ver eval/xadrez_backtest.mjs.

export const RITMOS = ['classico', 'rapido', 'blitz'];

// Ponto de partida do ajuste e reserva caso não haja partidas para ajustar um ritmo.
// Os valores publicados saem de data/xadrez/modelo.json, gravado pelo ajuste.
export const INICIAL = {
  classico: { a: 0.0085, b: 25, c0: 1.1, c1: 0.15 },
  rapido: { a: 0.0075, b: 15, c0: 0.6, c1: 0.1 },
  blitz: { a: 0.0065, b: 12, c0: 0.35, c1: 0.05 }
};

const sig = (x) => 1 / (1 + Math.exp(-x));

export function probs(p, rBrancas, rPretas) {
  const x = p.a * (rBrancas - rPretas + p.b);
  const c = Math.max(0, p.c0 + p.c1 * ((rBrancas + rPretas) / 2 - 2600) / 100);
  const v = sig(x - c), d = sig(-x - c);
  return { v, e: Math.max(0, 1 - v - d), d };
}

// Referência: Elo puro sem cor, com a taxa média de empates do ritmo.
export function probsElo(taxaEmpate, rBrancas, rPretas) {
  const esp = 1 / (1 + 10 ** (-(rBrancas - rPretas) / 400));
  const e = Math.min(taxaEmpate, 2 * Math.min(esp, 1 - esp));
  return { v: esp - e / 2, e, d: 1 - esp - e / 2 };
}

// Sorteia o resultado: 1 (brancas), 0.5 (empate) ou 0 (pretas).
export function sortear(pr, rnd) {
  const u = rnd();
  return u < pr.v ? 1 : u < pr.v + pr.e ? 0.5 : 0;
}

// Perda logarítmica média de três resultados (res = 1, 0.5 ou 0 para as brancas).
export function perda(partidas, f) {
  let s = 0;
  for (const g of partidas) {
    const pr = f(g.rb, g.rp);
    const q = g.res === 1 ? pr.v : g.res === 0 ? pr.d : pr.e;
    s -= Math.log(Math.max(q, 1e-9));
  }
  return s / partidas.length;
}

// Ajuste por máxima verossimilhança (Nelder–Mead em escalas normalizadas).
export function ajustar(partidas, inicio) {
  const esc = { a: 0.001, b: 10, c0: 0.1, c1: 0.05 };
  const chaves = Object.keys(esc);
  const dePonto = (x) => Object.fromEntries(chaves.map((k, i) => [k, x[i] * esc[k]]));
  const custo = (x) => {
    const p = dePonto(x);
    if (p.a <= 0) return Infinity;
    return perda(partidas, (rb, rp) => probs(p, rb, rp));
  };
  const x0 = chaves.map((k) => inicio[k] / esc[k]);
  const x = nelderMead(custo, x0, { passo: 1, iter: 600 });
  return Object.fromEntries(Object.entries(dePonto(x)).map(([k, v]) => [k, +v.toPrecision(5)]));
}

export function nelderMead(f, x0, { passo = 1, iter = 500, tol = 1e-9 } = {}) {
  const n = x0.length;
  let s = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + passo : v)))].map((x) => ({ x, f: f(x) }));
  for (let it = 0; it < iter; it++) {
    s.sort((p, q) => p.f - q.f);
    if (Math.abs(s[n].f - s[0].f) < tol) break;
    const c = x0.map((_, j) => s.slice(0, n).reduce((t, p) => t + p.x[j], 0) / n);
    const ponto = (k) => { const x = c.map((v, j) => v + k * (s[n].x[j] - v)); return { x, f: f(x) }; };
    const r = ponto(-1);
    if (r.f < s[0].f) { const e = ponto(-2); s[n] = e.f < r.f ? e : r; continue; }
    if (r.f < s[n - 1].f) { s[n] = r; continue; }
    const k = ponto(r.f < s[n].f ? -0.5 : 0.5);
    if (k.f < Math.min(r.f, s[n].f)) { s[n] = k; continue; }
    s = s.map((p, i) => (i === 0 ? p : (() => { const x = p.x.map((v, j) => s[0].x[j] + 0.5 * (v - s[0].x[j])); return { x, f: f(x) }; })()));
  }
  s.sort((p, q) => p.f - q.f);
  return s[0].x;
}
