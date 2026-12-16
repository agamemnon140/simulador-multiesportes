// Backtest de temporada da F1: em três pontos de cada temporada de 2016 a 2026 (antes do 1º
// GP, depois de 1/3 e de 2/3 dos GPs), simula o resto do ano com as notas daquele momento e
// compara com a classificação final. Testa o que o backtest por GP não vê: a incerteza do
// carro antes da temporada (sigma0, sigma0Regra), a deriva por GP (sigmaDeriva) e a
// convergência do pelotão.
//
// Medidas (menor é melhor): perda logarítmica do campeão de pilotos e de construtores, e RPS
// (escore de probabilidade ranqueada) da posição final de cada equipe e de cada piloto.
// A corrida é a de uma tacada (rápida); a incerteza da temporada é a mesma do volta a volta.
//
// Também mede no dado bruto se os carros convergem: a diferença de cada equipe para a média na
// quali no 1º terço da temporada contra a do último terço, e de um ano para o seguinte.
//
//   node eval/f1_temporada_backtest.mjs                 publicado e variações padrão
//   node eval/f1_temporada_backtest.mjs --n=400 --variantes='[{"convergencia":0.02}]'
//   node eval/f1_temporada_backtest.mjs --porteira      sai com erro se o publicado ficar
//                                                       pior que sem incerteza de temporada
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { prepararEventos } from '../engine/f1/dados.mjs';
import { replay, prepararPistas } from '../engine/f1/replay.mjs';
import { PADRAO, virarTemporada, linhagem } from '../engine/f1/modelo.mjs';
import { simularTemporada } from '../engine/f1/temporada.mjs';

const ler = (f) => readFileSync(new URL(`../data/f1/${f}`, import.meta.url), 'utf8');
const eventos = prepararEventos({ corridas: ler('corridas.csv'), resultados: ler('resultados.csv'), quali: ler('quali.csv'), perturbacoes: existsSync(new URL('../data/f1/perturbacoes.csv', import.meta.url)) ? ler('perturbacoes.csv') : '' });
const pistas = prepararPistas(lerCsv(ler('pistas.csv')));
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const N = +arg('n', 300), DE = +arg('de', 2016);

// classificação final real de cada temporada
const temporadas = {};
for (const ev of eventos.filter((e) => e.corrida)) (temporadas[ev.temporada] ??= []).push(ev);
const finalDe = (evs) => {
  const pil = {}, eq = {};
  for (const ev of evs) for (const r of [...ev.corrida, ...(ev.sprint_res ?? [])]) {
    pil[r.piloto] = (pil[r.piloto] ?? 0) + r.pontos;
    eq[linhagem(r.equipe)] = (eq[linhagem(r.equipe)] ?? 0) + r.pontos;
  }
  const vit = {};
  for (const ev of evs) { const v = ev.corrida.find((r) => r.posicao === 1); if (v) vit[v.piloto] = (vit[v.piloto] ?? 0) + 1; }
  const ordP = Object.keys(pil).sort((a, b) => pil[b] - pil[a] || (vit[b] ?? 0) - (vit[a] ?? 0));
  const ordE = Object.keys(eq).sort((a, b) => eq[b] - eq[a]);
  return { ordP, ordE };
};

// momentos de previsão: estado (copiado) antes do GP k de cada temporada
const contextos = [];
replay(eventos, pistas, PADRAO, {
  antes(estado, ev) {
    if (!ev.corrida) return;
    const evs = temporadas[ev.temporada];
    const k = evs.indexOf(ev);
    if (ev.temporada < DE) return;
    const marcos = [0, Math.floor(evs.length / 3), Math.floor((2 * evs.length) / 3)];
    if (!marcos.includes(k)) return;
    const clone = { ...estado, carro: structuredClone(estado.carro), piloto: structuredClone(estado.piloto), caos: {} };
    virarTemporada(clone, ev.temporada);
    const calendario = evs.map((e, j) => (j < k ? e : { ...e, corrida: null, sprint_res: null }));
    const entrantes = ev.corrida.filter((r) => r.tipo !== 'nao_largou').map((r) => ({ piloto: r.piloto, equipe: r.equipe }));
    contextos.push({ temporada: ev.temporada, k, estado: clone, calendario, entrantes, real: finalDe(evs) });
  }
});

const rps = (probs, real) => {
  // probs: distribuição da posição final (índice 0 = campeão); real: posição (0-based)
  let a = 0, s = 0;
  for (let i = 0; i < probs.length - 1; i++) { a += probs[i]; s += (a - (real <= i ? 1 : 0)) ** 2; }
  return s / Math.max(1, probs.length - 1);
};

export function avaliarTemporada(muda = {}) {
  const m = { n: 0, logP: 0, logE: 0, rpsE: 0, nE: 0, rpsP: 0, nP: 0, porMarco: [0, 0, 0].map(() => ({ n: 0, logP: 0, rpsE: 0 })) };
  for (const c of contextos) {
    const estado = { ...c.estado, p: { ...c.estado.p, motorVoltas: false, ...muda } };
    const r = simularTemporada(estado, c.calendario, c.entrantes, { n: N, semente: 1000 + c.temporada * 10 + c.k });
    const campeao = r.pilotos.find((p) => p.piloto === c.real.ordP[0]);
    const lp = -Math.log(Math.max(campeao?.titulo ?? 0, 1e-3));
    const campE = r.equipes.find((e) => e.equipe === c.real.ordE[0]);
    m.logP += lp; m.logE -= Math.log(Math.max(campE?.titulo ?? 0, 1e-3));
    let re = 0, ne = 0;
    for (const e of r.equipes) {
      const pos = c.real.ordE.indexOf(e.equipe);
      if (pos < 0) continue;
      re += rps(e.posicoes, Math.min(pos, e.posicoes.length - 1)); ne++;
    }
    m.rpsE += re; m.nE += ne;
    for (const p of r.pilotos) {
      const pos = c.real.ordP.indexOf(p.piloto);
      if (pos < 0) continue;
      m.rpsP += rps(p.posicoes, Math.min(pos, p.posicoes.length - 1)); m.nP++;
    }
    const marco = [0, 1, 2].find((i) => c.k === [0, Math.floor(c.calendario.length / 3), Math.floor((2 * c.calendario.length) / 3)][i]);
    const pm = m.porMarco[marco];
    pm.n++; pm.logP += lp; pm.rpsE += re / ne;
    m.n++;
  }
  return {
    momentos: m.n, logP: m.logP / m.n, logE: m.logE / m.n, rpsE: m.rpsE / m.nE, rpsP: m.rpsP / m.nP,
    porMarco: m.porMarco.map((x) => ({ logP: x.logP / x.n, rpsE: x.rpsE / x.n }))
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // convergência no dado bruto: diferença de cada equipe para a média do pelotão na quali (melhor
  // carro da equipe, % da pole), mediana do 1º terço da temporada contra a do último terço. A
  // inclinação é corrigida pela confiabilidade da medida do 1º terço (GPs pares contra ímpares).
  const med = (a) => { const x = [...a].sort((p, q) => p - q); return x[Math.floor(x.length / 2)]; };
  const paresC = [], paresR = [], paresConf = [];
  const porTemp = {};
  for (const ev of eventos.filter((e) => e.quali)) (porTemp[ev.temporada] ??= []).push(ev);
  const terco = (evs) => {
    const v = {};
    evs.forEach((ev, k) => {
      const porEq = {};
      for (const q of ev.quali) if (q.gap != null && q.gap < 5) porEq[linhagem(q.equipe)] = Math.min(porEq[linhagem(q.equipe)] ?? 99, q.gap);
      for (const [t, g] of Object.entries(porEq)) (v[t] ??= []).push([k, g]);
    });
    const centro = (f) => {
      const x = Object.fromEntries(Object.entries(v).map(([t, gs]) => [t, med(gs.filter(f).map((g) => g[1]))]).filter(([, g]) => g != null));
      const m = Object.values(x).reduce((a, b) => a + b, 0) / Object.keys(x).length;
      return Object.fromEntries(Object.entries(x).map(([t, g]) => [t, g - m]));
    };
    return { todos: centro(() => true), pares: centro((g) => g[0] % 2 === 0), impares: centro((g) => g[0] % 2 === 1) };
  };
  const anosQ = Object.keys(porTemp).map(Number).sort();
  const fimDe = {};
  for (const a of anosQ) {
    const evs = porTemp[a], n = evs.length, t = Math.floor(n / 3);
    const ini = terco(evs.slice(0, t)), fim = terco(evs.slice(n - t));
    for (const k in ini.todos) if (k in fim.todos) paresC.push({ a, ini: ini.todos[k], fim: fim.todos[k] });
    for (const k in ini.pares) if (k in ini.impares) paresConf.push({ ini: ini.pares[k], fim: ini.impares[k] });
    if (fimDe[a - 1]) for (const k in ini.todos) if (k in fimDe[a - 1]) paresR.push({ a, ini: fimDe[a - 1][k], fim: ini.todos[k] });
    fimDe[a] = fim.todos;
  }
  const reg = (xs) => {
    const mx = xs.reduce((a, x) => a + x.ini, 0) / xs.length, my = xs.reduce((a, x) => a + x.fim, 0) / xs.length;
    return xs.reduce((a, x) => a + (x.ini - mx) * (x.fim - my), 0) / xs.reduce((a, x) => a + (x.ini - mx) ** 2, 0);
  };
  const conf = Math.min(1, 2 * reg(paresConf) / (1 + reg(paresConf))); // Spearman–Brown
  const dp = (xs, k) => Math.sqrt(xs.reduce((a, x) => a + x[k] ** 2, 0) / xs.length);
  const incl = reg(paresC) / conf;
  const nGp = 0.66 * med(anosQ.map((a) => porTemp[a].length));
  console.log(`Quali, 1º terço → último terço da temporada (${paresC.length} equipes-temporada, ${anosQ[0]}–${anosQ.at(-1)}):`);
  console.log(`  inclinação ${reg(paresC).toFixed(3)}, corrigida pela confiabilidade (${conf.toFixed(2)}): ${incl.toFixed(3)} → convergência ≈ ${(1 - Math.min(1, incl) ** (1 / nGp)).toFixed(4)} por GP`);
  console.log(`  desvio do pelotão ${dp(paresC, 'ini').toFixed(3)} → ${dp(paresC, 'fim').toFixed(3)} (% da volta)`);
  console.log('  por ano: ' + anosQ.map((a) => { const xs = paresC.filter((x) => x.a === a); return xs.length ? `${a} ${dp(xs, 'ini').toFixed(2)}→${dp(xs, 'fim').toFixed(2)}` : ''; }).filter(Boolean).join(' · '));
  const regra = paresR.filter((x) => [2015, 2018, 2023, 2027].includes(x.a)), outros = paresR.filter((x) => ![2015, 2018, 2023, 2027].includes(x.a));
  console.log(`  fim de um ano → início do seguinte: inclinação ${(reg(outros) / conf).toFixed(3)} (anos comuns), ${(reg(regra) / conf).toFixed(3)} (do 1º para o 2º ano de regra)`);

  const variantes = JSON.parse(arg('variantes', 'null')) ?? [
    { sigma0: 0, sigma0Regra: 0, sigmaDeriva: 0 },
    {},
    { convergencia: 0.01 }, { convergencia: 0.02 }, { convergencia: 0.04 },
    { sigma0: 0.1 }, { sigma0: 0.3 }, { sigma0Regra: 0.4 }, { sigmaDeriva: 0.02 }, { sigmaDeriva: 0.06 }
  ];
  console.log(`\nTemporadas ${DE}–2026, ${contextos.length} momentos, ${N} simulações cada (campeão pilotos / construtores log; RPS equipes / pilotos):`);
  const linhas = variantes.map((v) => [JSON.stringify(v), avaliarTemporada(v)]);
  for (const [nome, r] of linhas) {
    console.log(nome.padEnd(46), r.logP.toFixed(4), r.logE.toFixed(4), r.rpsE.toFixed(4), r.rpsP.toFixed(4),
      ' | marcos', r.porMarco.map((x) => `${x.logP.toFixed(3)}/${x.rpsE.toFixed(4)}`).join(' '));
  }
  if (process.argv.includes('--porteira')) {
    const pub = linhas.find(([n]) => n === '{}')?.[1], sem = linhas.find(([n]) => n.includes('"sigma0":0,'))?.[1];
    if (pub && sem && pub.rpsE > sem.rpsE) { console.error('Porteira aberta: incerteza de temporada piora o RPS das equipes'); process.exitCode = 1; }
  }
}
