// Backtest do futebol europeu: cada jogo previsto com a força da véspera, todas as competições
// no mesmo replay. 2021-22 é aquecimento; 2022-23 e 2023-24 escolhem os parâmetros; de 2024-25
// em diante é conferência fora da amostra.
//
//   node eval/futebol_backtest.mjs             tabela de perda logarítmica e Brier
//   node eval/futebol_backtest.mjs --grade     procura os parâmetros no período de ajuste
//   node eval/futebol_backtest.mjs --porteira  sai com erro se o modelo adotado piora o ponto de
//                                              partida (motor do Brasileirão sem ajuste) na
//                                              conferência
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { prepararJogos, rodar, PADRAO } from '../engine/futebol/modelo.mjs';
import { medir } from '../engine/futebol/forca.mjs';
import { porId } from '../engine/futebol/competicoes.mjs';
import { coeficienteDe } from '../engine/futebol/coeficiente.mjs';

const arq = (f) => new URL(`../data/futebol/${f}`, import.meta.url);
const jogos = prepararJogos(readFileSync(arq('jogos.csv'), 'utf8'));
const times = Object.fromEntries(lerCsv(readFileSync(arq('times.csv'), 'utf8')).map((t) => [t.id, t]));
const coef = existsSync(arq('coeficientes.csv')) ? lerCsv(readFileSync(arq('coeficientes.csv'), 'utf8')) : [];
const coeficiente = coeficienteDe(coef, times);

export const BASE = { alfa: { atk: 0.05, def: 0.08 }, par: false, pesoCasa: 0.56, regressao: 0,
  estreia: { liga: 0, segunda: 0, uefa: 0, copa: 0 }, pais: {} };

const AJUSTE = ['2022-07-01', '2024-07-01'], CONF = ['2024-07-01', '2100-01-01'];
const RECORTES = [
  ['11 ligas', (j) => porId[j.comp]?.tipo === 'liga'],
  ['copas da UEFA', (j) => porId[j.comp]?.tipo === 'uefa'],
  ['copas nacionais', (j) => porId[j.comp]?.tipo === 'copa']
];
const avaliar = (prev, [de, ate], f) => medir(prev.filter((x) => x.jogo.data >= de && x.jogo.data < ate && f(x.jogo)));

// O mercado: odds médias do football-data.co.uk, sem a margem (proporcional), nos jogos de liga
// das temporadas que o arquivo tem.
function mercado(prev) {
  if (!existsSync(arq('fd.csv'))) return [];
  const odds = new Map();
  for (const r of lerCsv(readFileSync(arq('fd.csv'), 'utf8'))) {
    if (!r.casa_id || !r.odd_c) continue;
    const q = [1 / +r.odd_c, 1 / +r.odd_e, 1 / +r.odd_f], s = q[0] + q[1] + q[2];
    odds.set(`${r.casa_id}|${r.fora_id}|${r.temporada}`, q.map((x) => x / s));
  }
  const out = [];
  for (const x of prev) {
    const o = odds.get(`${x.jogo.casa}|${x.jogo.fora}|${x.jogo.temporada}`);
    if (o) out.push({ modelo: x, mercado: { jogo: x.jogo, pH: o[0], pD: o[1], pA: o[2] } });
  }
  return out;
}

const args = process.argv.slice(2);
if (args.includes('--grade')) {
  const linhas = [];
  for (const a of [0.05, 0.08, 0.12])
    for (const pc of [0.56])
      for (const reg of [0, 0.2])
        for (const [par, normLiga] of [[true, false], [false, false], [false, true]]) {
          const p = { ...PADRAO, alfa: { atk: a, def: a * 1.6 }, pesoCasa: pc, regressao: reg, par, normLiga };
          const { previsoes } = rodar(jogos, p, { coeficiente });
          const m = avaliar(previsoes, AJUSTE, () => true), l = avaliar(previsoes, AJUSTE, RECORTES[0][1]), u = avaliar(previsoes, AJUSTE, RECORTES[1][1]);
          linhas.push([m.perda, l.perda, u.perda, `alfa ${a} casa ${pc} regressão ${reg} par ${par} norm ${normLiga}`]);
        }
  linhas.sort((x, y) => x[0] - y[0]);
  for (const l of linhas.slice(0, 12)) console.log(l.slice(0, 3).map((x) => x.toFixed(4)).join('  '), l[3]);
  process.exit(0);
}

const modelos = {
  'motor do Brasileirão, sem ajuste': rodar(jogos, BASE).previsoes,
  'modelo adotado': rodar(jogos, PADRAO, { coeficiente }).previsoes
};
const res = {};
for (const [periodo, rot] of [[AJUSTE, 'ajuste 2022-23 a 2023-24'], [CONF, 'conferência 2024-25 em diante']]) {
  console.log(`\n${rot}`);
  for (const [nr, f] of RECORTES) {
    const ms = Object.entries(modelos).map(([nm, prev]) => [nm, avaliar(prev, periodo, f)]);
    if (!ms[0][1].n) continue;
    console.log(`  ${nr} (${ms[1][1].n} jogos)`);
    for (const [nm, m] of ms) { res[`${rot}|${nr}|${nm}`] = m; console.log(`    ${nm.padEnd(34)} perda ${m.perda.toFixed(4)}  Brier ${m.brier.toFixed(4)}`); }
  }
}

const par = mercado(modelos['modelo adotado'].filter((x) => porId[x.jogo.comp]?.tipo === 'liga'));
if (par.length) {
  const mm = medir(par.map((x) => x.modelo)), mk = medir(par.map((x) => x.mercado));
  console.log(`\nContra o mercado (odds médias, ${par.length} jogos de liga com odds no football-data):`);
  console.log(`    modelo adotado                     perda ${mm.perda.toFixed(4)}  Brier ${mm.brier.toFixed(4)}`);
  console.log(`    mercado                            perda ${mk.perda.toFixed(4)}  Brier ${mk.brier.toFixed(4)}`);
  res.mercado = { modelo: mm, mercado: mk };
}

if (args.includes('--porteira')) {
  // A camada nova (degraus de partida e coeficiente UEFA) tem de melhorar o conjunto e não pode
  // piorar as ligas em mais de 0,001 (nas ligas, depois do aquecimento, os dois quase coincidem).
  const k = 'conferência 2024-25 em diante|';
  const todos = (nm) => avaliar(modelos[nm], CONF, () => true).perda;
  const a = res[k + '11 ligas|modelo adotado'].perda, b = res[k + '11 ligas|motor do Brasileirão, sem ajuste'].perda;
  const ta = todos('modelo adotado'), tb = todos('motor do Brasileirão, sem ajuste');
  console.log(`\nporteira: todos os jogos ${ta.toFixed(4)} contra ${tb.toFixed(4)}; ligas ${a.toFixed(4)} contra ${b.toFixed(4)}`);
  if (!(ta < tb && a <= b + 0.001)) { console.error('porteira: o modelo adotado piora o ponto de partida'); process.exit(1); }
  console.log('porteira: ok');
}
