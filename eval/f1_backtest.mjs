// Backtest da F1: antes de cada GP de 2016 a 2026 (2014–2015 aquecem as notas), simula o fim
// de semana com o grid real e compara com o resultado: vencedor (perda logarítmica), pódio e
// zona de pontos (Brier por piloto) e pole (perda logarítmica).
//
// Modelos:
//   base        uma nota por carro e por piloto, quali e corrida com o mesmo peso, sem pista
//   sem pista   notas de volta única e de corrida separadas (distância aprendida), sem pista
//   publicado   separadas + pistas em 4 dimensões
// Porteira: o publicado não pode ter perda logarítmica do vencedor pior que a base.
//
//   node eval/f1_backtest.mjs             tabela por modelo e calibração
//   node eval/f1_backtest.mjs --porteira  sai com erro se a porteira não fechar
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../engine/csv.mjs';
import { mulberry32 } from '../engine/rng.mjs';
import { prepararEventos } from '../engine/f1/dados.mjs';
import { replay, prepararPistas } from '../engine/f1/replay.mjs';
import { PADRAO } from '../engine/f1/modelo.mjs';
import { simularGP } from '../engine/f1/temporada.mjs';

const ler = (f) => readFileSync(new URL(`../data/f1/${f}`, import.meta.url), 'utf8');
const eventos = prepararEventos({ corridas: ler('corridas.csv'), resultados: ler('resultados.csv'), quali: ler('quali.csv'), perturbacoes: existsSync(new URL('../data/f1/perturbacoes.csv', import.meta.url)) ? ler('perturbacoes.csv') : '' });
const pistas = prepararPistas(lerCsv(ler('pistas.csv')));
const DE = 2016, N_PADRAO = 3000;
let N = N_PADRAO;

export function avaliar(p, { de = DE, ate = 9999, preparar = null, n: N = N_PADRAO } = {}) {
  const rnd = mulberry32(538);
  const m = { gps: 0, logV: 0, logP: 0, brPod: 0, brPts: 0, nPil: 0, calib: Array.from({ length: 10 }, () => [0, 0, 0]) };
  replay(eventos, pistas, p, {
    antes(estado, ev) {
      if (ev.temporada < de || ev.temporada > ate || !ev.corrida) return;
      const entrantes = ev.corrida.filter((r) => r.tipo !== 'nao_largou').map((r) => ({ piloto: r.piloto, equipe: r.equipe }));
      if (entrantes.length < 10) return;
      estado.temporada = ev.temporada; // simula com as notas já viradas para a temporada
      if (preparar) preparar(estado, ev);
      const vit = new Array(entrantes.length).fill(0), pod = vit.slice(), pts = vit.slice(), pole = vit.slice();
      for (let s = 0; s < N; s++) {
        const r = simularGP(estado, entrantes, ev.circuito, rnd);
        pole[r.pole]++;
        r.corrida.ordem.forEach((i, pos) => { if (pos === 0) vit[i]++; if (pos < 3) pod[i]++; if (pos < 10) pts[i]++; });
      }
      const real = Object.fromEntries(ev.corrida.map((r) => [r.piloto, r]));
      const iV = entrantes.findIndex((e) => real[e.piloto].posicao === 1 && real[e.piloto].tipo === 'chegou');
      m.logV -= Math.log(Math.max(vit[iV] / N, 1e-3));
      const poleReal = ev.quali?.find((q) => q.posicao === 1)?.piloto;
      const iP = entrantes.findIndex((e) => e.piloto === poleReal);
      if (iP >= 0) m.logP -= Math.log(Math.max(pole[iP] / N, 1e-3));
      entrantes.forEach((e, i) => {
        const r = real[e.piloto];
        const emPod = r.tipo === 'chegou' && r.posicao <= 3 ? 1 : 0, emPts = r.tipo === 'chegou' && r.posicao <= 10 ? 1 : 0;
        m.brPod += (pod[i] / N - emPod) ** 2;
        m.brPts += (pts[i] / N - emPts) ** 2;
        const f = Math.min(9, Math.floor((pod[i] / N) * 10));
        m.calib[f][0]++; m.calib[f][1] += pod[i] / N; m.calib[f][2] += emPod;
      });
      m.gps++; m.nPil += entrantes.length;
    }
  });
  return { gps: m.gps, logV: m.logV / m.gps, logP: m.logP / m.gps, brPod: m.brPod / m.nPil, brPts: m.brPts / m.nPil, calib: m.calib };
}

const MODELOS = {
  base: { ...PADRAO, separarQc: false, usarPista: false },
  'sem pista': { ...PADRAO, usarPista: false },
  publicado: PADRAO
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const linhas = Object.entries(MODELOS).map(([nome, p]) => [nome, avaliar(p)]);
  console.log(`F1 ${DE}–2026, ${linhas[0][1].gps} GPs, ${N} simulações por GP`);
  console.log('modelo'.padEnd(12), 'vencedor(log)', 'pole(log)', 'pódio(brier)', 'pontos(brier)');
  for (const [nome, r] of linhas) {
    console.log(nome.padEnd(12), r.logV.toFixed(4).padStart(13), r.logP.toFixed(4).padStart(9), r.brPod.toFixed(4).padStart(12), r.brPts.toFixed(4).padStart(13));
  }
  console.log(`referência: sorteio entre 20 pilotos = ${Math.log(20).toFixed(4)} no vencedor`);
  console.log('\ncalibração do pódio (publicado): faixa, pilotos, previsto, ocorrido');
  for (const [i, [n, prev, oc]] of linhas[2][1].calib.entries()) {
    if (n) console.log(`${i * 10}–${i * 10 + 10}%`.padEnd(8), String(n).padStart(5), ((prev / n) * 100).toFixed(1).padStart(6), ((oc / n) * 100).toFixed(1).padStart(6));
  }
  if (process.argv.includes('--porteira')) {
    const [base, pub] = [linhas[0][1], linhas[2][1]];
    if (pub.logV > base.logV) {
      console.error(`\nPorteira aberta: publicado (${pub.logV.toFixed(4)}) pior que a base (${base.logV.toFixed(4)}) no vencedor`);
      process.exit(1);
    }
    console.log('\nPorteira fechada: o publicado não piora a base no vencedor.');
  }
}
