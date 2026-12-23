// O draft de bilheteria do podcast The Town: cada lado escolhe 7 filmes e ganha de presente do outro uma
// "bomba" (filme caro, de US$ 100 milhões ou mais, que deve fracassar). Vence a soma de bilheteria mundial
// menos orçamento de produção.
import { normal } from '../rng.mjs';

export const ESCOLHAS = 7;
export const ORCAMENTO_BOMBA = 100;
// Parte do erro que é comum a todos os filmes que ainda vão estrear (o ano ser forte ou fraco).
const DESVIO_ANO = 0.08;

// Ordem de escolha: alternada, um filme por vez (como em 2026), depois as bombas.
export const vezDe = (i, lados) => lados[i % 2];

// filme: { mu, sd, piso, orc, sdOrc }: logaritmo da bilheteria final (média e desvio), o que já faturou,
// orçamento e desvio do logaritmo do orçamento quando é estimado. Devolve lucro por filme em cada simulação.
export function sortearLucro(f, comum, rnd) {
  const sdProprio = Math.sqrt(Math.max(0, f.sd * f.sd - (f.piso ? 0 : DESVIO_ANO ** 2)));
  const bruta = f.sd ? Math.exp(f.mu + (f.piso ? 0 : comum) + sdProprio * normal(rnd)) : Math.exp(f.mu);
  const orc = f.sdOrc ? f.orc * Math.exp(f.sdOrc * normal(rnd)) : f.orc;
  return Math.max(bruta, f.piso ?? 0) - orc;
}

// times: { lado: [filme, …] }. Chance de cada lado vencer e a distribuição da soma.
export function simularDraft(times, { n = 10000, rnd }) {
  const lados = Object.keys(times);
  const somas = Object.fromEntries(lados.map((l) => [l, new Float64Array(n)]));
  const venceu = Object.fromEntries(lados.map((l) => [l, 0]));
  for (let i = 0; i < n; i++) {
    const comum = DESVIO_ANO * normal(rnd);
    let melhor = -Infinity, quem = null;
    for (const l of lados) {
      let s = 0;
      for (const f of times[l]) s += sortearLucro(f, comum, rnd);
      somas[l][i] = s;
      if (s > melhor) { melhor = s; quem = l; }
    }
    venceu[quem]++;
  }
  return Object.fromEntries(lados.map((l) => {
    const o = somas[l].slice().sort();
    return [l, { vence: venceu[l] / n, media: o.reduce((a, b) => a + b, 0) / n, p10: o[Math.floor(n * 0.1)], p90: o[Math.floor(n * 0.9)] }];
  }));
}

// Lucro médio esperado de um filme (a média da lognormal fica acima da mediana).
export const lucroEsperado = (f) => Math.max(Math.exp(f.mu + f.sd * f.sd / 2), f.piso ?? 0) - f.orc * Math.exp((f.sdOrc ?? 0) ** 2 / 2);
