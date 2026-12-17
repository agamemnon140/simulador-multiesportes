// Backtest da F2: antes de cada rodada de 2019 a 2026 (2017–2018 aquecem as notas), simula o
// fim de semana com o grid real e compara com o resultado: pole, vencedor da sprint (só de
// 2022 em diante, quando a sprint passou a inverter os 10 primeiros da classificação) e
// vencedor da corrida longa (perda logarítmica), pódio e zona de pontos da longa (Brier).
//
// Modelos:
//   base       uma nota por equipe e por piloto, quali e corrida com o mesmo peso, sem efeito
//              do grid na corrida, estreante sem a F3
//   sem F3     notas de volta única e de corrida separadas, efeito do grid, ganho de experiência
//   publicado  o anterior + o estreante herda a nota da F3
// Porteira: o publicado não pode ter perda logarítmica total (pole + sprint + longa) pior que a base.
//
//   node eval/f2_backtest.mjs             tabela por modelo e calibração
//   node eval/f2_backtest.mjs --porteira  sai com erro se a porteira não fechar
//   node eval/f2_backtest.mjs --ajustar   busca simples dos parâmetros (demora)
import { readFileSync } from 'node:fs';
import { mulberry32 } from '../engine/rng.mjs';
import { prepararRodadas } from '../engine/f2/dados.mjs';
import { PADRAO, replay, notasF3AteData } from '../engine/f2/modelo.mjs';
import { simularRodada, sortearDesvios } from '../engine/f2/temporada.mjs';

const ler = (f) => readFileSync(new URL(`../data/f2/${f}`, import.meta.url), 'utf8');
const rodadas = prepararRodadas(ler('sessoes.csv'));
const rodadasF3 = prepararRodadas(ler('f3_sessoes.csv'));
const DE = 2019;
const argN = process.argv.find((a) => a.startsWith('--n='));
const N = argN ? +argN.slice(4) : 2000;

const cacheF3 = new Map();
const f3De = (p) => {
  const k = `${p.aEquipe}|${p.aPiloto}|${p.aCruzado}|${p.separarQc}|${p.pesoSprint}|${p.gradeLonga}|${p.gradeSprint}`;
  if (!cacheF3.has(k)) cacheF3.set(k, notasF3AteData(rodadasF3, p));
  return cacheF3.get(k);
};

export function avaliar(p, { de = DE, ate = 9999, n = N } = {}) {
  const rnd = mulberry32(538);
  const m = { rod: 0, logL: 0, logS: 0, nS: 0, logP: 0, nP: 0, brPod: 0, brPts: 0, nPil: 0, calib: Array.from({ length: 10 }, () => [0, 0, 0]) };
  let feitasNaTemporada = 0, tAtual = null;
  replay(rodadas, p, {
    f3: p.pesoF3 ? f3De(p) : null,
    antes(estado, r) {
      if (r.temporada !== tAtual) { tAtual = r.temporada; feitasNaTemporada = 0; }
      feitasNaTemporada++;
      if (r.temporada < de || r.temporada > ate) return;
      const longa = r.sessoes.find((s) => s.sessao === 'longa' && !s.cancelada);
      if (!longa) return;
      const entrantes = longa.obs.filter((o) => o.situacao !== 'DNS').map((o) => ({ piloto: o.piloto, equipe: o.equipe }));
      if (entrantes.length < 10) return;
      estado.temporada = r.temporada; // simula com as notas já viradas para a temporada
      const nE = entrantes.length;
      const vit = new Array(nE).fill(0), pod = vit.slice(), pts = vit.slice(), pole = vit.slice(), spr = vit.slice();
      for (let s = 0; s < n; s++) {
        const { desvio, desvioP } = sortearDesvios(estado, entrantes, rnd, feitasNaTemporada - 1, {});
        const x = simularRodada(estado, entrantes, rnd, { desvio, desvioP });
        pole[x.pole]++; spr[x.sprint.ordem[0]]++;
        x.longa.ordem.forEach((i, pos) => { if (pos === 0) vit[i]++; if (pos < 3) pod[i]++; if (pos < 10) pts[i]++; });
      }
      const idx = (d) => entrantes.findIndex((e) => e.piloto === d);
      const lg = (c) => -Math.log(Math.max(c / n, 1e-3));
      const real = Object.fromEntries(longa.obs.map((o) => [o.piloto, o]));
      const iV = idx(longa.obs.find((o) => o.pos === 1 && o.situacao === 'finished')?.piloto);
      if (iV < 0) return;
      m.logL += lg(vit[iV]);
      const q = r.sessoes.find((s) => s.sessao === 'quali');
      const iP = idx(q?.obs.find((o) => o.pos === 1)?.piloto);
      if (iP >= 0) { m.logP += lg(pole[iP]); m.nP++; }
      const sp = r.sessoes.find((s) => s.sessao === 'sprint');
      const iS = r.temporada >= 2022 ? idx(sp?.obs.find((o) => o.pos === 1 && o.situacao === 'finished')?.piloto) : -1;
      if (iS >= 0) { m.logS += lg(spr[iS]); m.nS++; }
      entrantes.forEach((e, i) => {
        const o = real[e.piloto];
        const emPod = o.situacao === 'finished' && o.pos <= 3 ? 1 : 0, emPts = o.situacao === 'finished' && o.pos <= 10 ? 1 : 0;
        m.brPod += (pod[i] / n - emPod) ** 2;
        m.brPts += (pts[i] / n - emPts) ** 2;
        const f = Math.min(9, Math.floor((pod[i] / n) * 10));
        m.calib[f][0]++; m.calib[f][1] += pod[i] / n; m.calib[f][2] += emPod;
      });
      m.rod++; m.nPil += nE;
    }
  });
  const r = { rodadas: m.rod, logL: m.logL / m.rod, logS: m.logS / m.nS, logP: m.logP / m.nP, brPod: m.brPod / m.nPil, brPts: m.brPts / m.nPil, calib: m.calib };
  r.total = r.logL + r.logS + r.logP;
  return r;
}

export const MODELOS = {
  base: { ...PADRAO, separarQc: false, gradeLonga: 0, gradeSprint: 0, pesoF3: 0, ganhoAno: 0 },
  'sem F3': { ...PADRAO, pesoF3: 0 },
  publicado: PADRAO
};

function ajustar() {
  // busca coordenada a coordenada, com menos simulações por rodada
  const passos = {
    aEquipe: [0.03, 0.06, 0.1, 0.15], aPiloto: [0.02, 0.04, 0.06, 0.09], aCruzado: [0.5, 0.7, 1], pesoSprint: [0.1, 0.3, 0.6],
    gradeLonga: [0.02, 0.03, 0.045, 0.06], gradeSprint: [0, 0.01, 0.02, 0.03], regressao: [0.3, 0.5, 0.7],
    pilotoNovo: [0, 0.05, 0.1], pesoF3: [0.5, 0.75, 1, 1.25], ganhoAno: [0, 0.05, 0.1],
    sigmaQ: [0.3, 0.4, 0.5, 0.6], sigmaC: [0.4, 0.5, 0.65, 0.8], rho: [0.3, 0.5, 0.7], sigmaPiloto0: [0, 0.05, 0.1], aAbandono: [0.01, 0.03, 0.06]
  };
  let p = { ...PADRAO };
  let melhor = avaliar(p, { n: 600 }).total;
  console.log('início', melhor.toFixed(4));
  for (let volta = 0; volta < 2; volta++) {
    for (const [k, vs] of Object.entries(passos)) {
      for (const v of vs) {
        if (v === p[k]) continue;
        const t = avaliar({ ...p, [k]: v }, { n: 600 }).total;
        if (t < melhor - 0.002) { melhor = t; p = { ...p, [k]: v }; console.log(`${k} = ${v}: ${t.toFixed(4)}`); }
      }
    }
  }
  console.log(JSON.stringify(p));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--ajustar')) { ajustar(); process.exit(0); }
  const linhas = Object.entries(MODELOS).map(([nome, p]) => [nome, avaliar(p)]);
  console.log(`F2 ${DE}–2026, ${linhas[0][1].rodadas} rodadas, ${N} simulações por rodada`);
  console.log('modelo'.padEnd(10), 'longa(log)', 'sprint(log)', 'pole(log)', 'total', 'pódio(brier)', 'pontos(brier)');
  for (const [nome, r] of linhas) {
    console.log(nome.padEnd(10), r.logL.toFixed(4).padStart(10), r.logS.toFixed(4).padStart(11), r.logP.toFixed(4).padStart(9),
      r.total.toFixed(4).padStart(7), r.brPod.toFixed(4).padStart(12), r.brPts.toFixed(4).padStart(13));
  }
  console.log(`referência: sorteio entre 22 pilotos = ${Math.log(22).toFixed(4)} por vencedor`);
  console.log('\ncalibração do pódio da longa (publicado): faixa, pilotos, previsto, ocorrido');
  for (const [i, [c, prev, oc]] of linhas[2][1].calib.entries()) {
    if (c) console.log(`${i * 10}–${i * 10 + 10}%`.padEnd(8), String(c).padStart(5), ((prev / c) * 100).toFixed(1).padStart(6), ((oc / c) * 100).toFixed(1).padStart(6));
  }
  if (process.argv.includes('--porteira')) {
    const [base, pub] = [linhas[0][1], linhas[2][1]];
    if (pub.total > base.total) {
      console.error(`\nPorteira aberta: publicado (${pub.total.toFixed(4)}) pior que a base (${base.total.toFixed(4)})`);
      process.exit(1);
    }
    console.log('\nPorteira fechada: o publicado não piora a base.');
  }
}
