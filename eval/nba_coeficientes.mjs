// Ajusta os pesos da nota de jogador da NBA (engine/nba/jogadores.mjs) e grava
// data/nba/coeficientes.json. Amostra: temporadas de jogador com 300+ minutos, de 2016 a 2021
// (o backtest mede de 2022 em diante, fora da amostra).
//
//   node eval/nba_coeficientes.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { prepararLinhas } from '../engine/nba/dados.mjs';
import { ajustarCoeficientes, porMinuto, ESTATS } from '../engine/nba/jogadores.mjs';

const DIR = new URL('../data/nba/', import.meta.url);
const DE = 2016, ATE = 2021;

const amostras = [];
for (const arq of readdirSync(new URL('jogadores/', DIR)).filter((f) => f.endsWith('.csv'))) {
  const t = +arq.slice(0, 4);
  if (t < DE || t > ATE) continue;
  const idx = prepararLinhas([readFileSync(new URL(`jogadores/${arq}`, DIR), 'utf8')]);
  const somas = {};
  for (const linhas of Object.values(idx)) {
    for (const l of linhas) {
      const s = (somas[l.atleta] ??= Object.fromEntries([['min', 0], ['pm', 0], ...ESTATS.map((k) => [k, 0])]));
      s.min += l.min; s.pm += l.pm;
      for (const k of ESTATS) s[k] += l[k];
    }
  }
  for (const s of Object.values(somas)) {
    if (s.min < 300) continue;
    amostras.push({ x: porMinuto(s), y: (s.pm / s.min) * 48, w: s.min });
  }
}

const coef = ajustarCoeficientes(amostras);
// Centraliza: o jogador médio (ponderado por minutos) vale 0.
const media = amostras.reduce((s, a) => s + a.w * (coef.intercepto + ESTATS.reduce((u, k, i) => u + coef.pesos[k] * a.x[i], 0)), 0)
  / amostras.reduce((s, a) => s + a.w, 0);
coef.intercepto -= media;
coef.amostra = { temporadas: `${DE}-${ATE}`, jogadores_temporada: amostras.length };
writeFileSync(new URL('coeficientes.json', DIR), JSON.stringify(coef, null, 1) + '\n');
console.log(JSON.stringify(coef, null, 1));
