// A força única de cada time (clube ou seleção), como no motor do Brasileirão: dois números,
// ataque (maior = marca mais) e defesa (menor = sofre menos). A partida é simétrica,
// ataque = e^ρ e defesa = e^−ρ; depois disso todo jogo real, de qualquer competição, mexe na
// força em ordem de data. É assim que jogos europeus ligam as ligas: o mesmo par de números
// vale na liga, na copa nacional e na Champions.
import { calcL, calcProbs, atualizar, ALFAS } from './nucleo.mjs';

export const novaForca = () => ({ atk: {}, def: {} });

export function semear(forca, time, rho) {
  forca.atk[time] = Math.exp(rho);
  forca.def[time] = Math.exp(-rho);
}

export const rhoDe = (forca, t) => Math.log(forca.atk[t] / forca.def[t]) / 2;

// Normalizadores de um jogo. Na liga, Ka e Kd fixos (a média dos participantes). Com
// `par: true`, a média geométrica dos dois lados: o jogo é medido só pela diferença entre
// eles, e os limites do núcleo (ataque e defesa entre 0,3 e 3) valem para a razão entre os
// dois, não para a distância até uma média arbitrária. É o que serve a um conjunto aberto,
// de 200 seleções, onde as melhores ficariam todas presas no teto.
export function normalizadores(forca, casa, fora, ctx) {
  if (ctx.par) return { Ka: Math.sqrt(forca.atk[casa] * forca.atk[fora]), Kd: Math.sqrt(forca.def[casa] * forca.def[fora]) };
  return { Ka: ctx.Ka ?? 1, Kd: ctx.Kd ?? 1 };
}

// Gols esperados e V/E/D de um jogo com a força de agora. ctx: { mc, mf } (gols esperados de
// mandante e visitante na competição; campo neutro = metade para cada) e, nas ligas, os
// normalizadores Ka e Kd (média do ataque e da defesa dos participantes), que fazem a média
// de λ da liga ser a média de gols dela.
export function previsao(forca, casa, fora, ctx) {
  const { Ka, Kd } = normalizadores(forca, casa, fora, ctx);
  const { lC, lF } = calcL(forca.atk[casa] / Ka, forca.def[casa] / Kd, forca.atk[fora] / Ka, forca.def[fora] / Kd, ctx.mc, ctx.mf);
  return { lC, lF, ...calcProbs(lC, lF) };
}

// Replay cronológico: prevê cada jogo com a força da véspera e só então atualiza com o placar.
//   jogos      em ordem de data; { casa, fora, gc, gf } (gc null = não jogado, pulado)
//   contexto   (jogo) => { mc, mf, Ka?, Kd?, w? }; w multiplica os alfas (0 = não mexe)
//   novo       (time, jogo) => ρ de partida de um time que aparece pela primeira vez
//   alfa       { atk, def }
// Devolve a previsão de cada jogo disputado (o que o backtest avalia).
export function replay(jogos, forca, contexto, { alfa = ALFAS.conservador, novo = () => 0 } = {}) {
  const out = [];
  for (const g of jogos) {
    if (g.gc === null || g.gc === undefined) continue;
    for (const t of [g.casa, g.fora]) if (forca.atk[t] === undefined) semear(forca, t, novo(t, g));
    const ctx = contexto(g);
    const p = previsao(forca, g.casa, g.fora, ctx);
    out.push({ jogo: g, ...p });
    const w = ctx.w ?? 1;
    if (w > 0) {
      const { Ka, Kd } = normalizadores(forca, g.casa, g.fora, ctx);
      const a = { c: forca.atk[g.casa] / Ka, f: forca.atk[g.fora] / Ka }, d = { c: forca.def[g.casa] / Kd, f: forca.def[g.fora] / Kd };
      atualizar(a, d, 'c', 'f', g.gc, g.gf, p.lC, p.lF, { atk: alfa.atk * w, def: alfa.def * w });
      forca.atk[g.casa] = a.c * Ka; forca.def[g.casa] = d.c * Kd;
      forca.atk[g.fora] = a.f * Ka; forca.def[g.fora] = d.f * Kd;
    }
  }
  return out;
}

// Perda logarítmica e Brier de V/E/D de uma lista de previsões do replay.
export function medir(prev) {
  let ll = 0, br = 0;
  for (const p of prev) {
    const r = p.jogo.gc > p.jogo.gf ? 'pH' : p.jogo.gc < p.jogo.gf ? 'pA' : 'pD';
    ll -= Math.log(Math.max(1e-12, p[r]));
    for (const k of ['pH', 'pD', 'pA']) br += ((k === r ? 1 : 0) - p[k]) ** 2;
  }
  return { n: prev.length, perda: ll / prev.length, brier: br / prev.length };
}
