// Monte Carlo da F2: cada rodada (classificação, sprint com grid invertido e corrida longa) e
// a temporada inteira. Roda no Node (projeção) e no navegador (worker do "e se").
import { mulberry32, normal } from '../rng.mjs';
import { prever, pilotoDe, chanceAbandono } from './modelo.mjs';

export const PONTOS_LONGA = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const PONTOS_SPRINT = [10, 8, 6, 5, 4, 3, 2, 1];
export const PONTOS_POLE = 2;
export const PONTOS_VR = 1; // volta mais rápida, se terminar entre os 10
export const INVERTIDOS = 10; // os 10 primeiros da classificação largam ao contrário na sprint

const RHO_Q = Math.sqrt(0.7), RHO_Q2 = Math.sqrt(0.3); // parte da volta de quali que é a forma do fim de semana

// Uma rodada. `entrantes` = [{ piloto, equipe }]; `desvio` = { equipe: % } e `desvioP` =
// { piloto: % } somam à nota (incerteza da temporada e ajustes do "e se"). `fixo` = pilotos
// nas primeiras posições da corrida longa, na ordem. Com `registro` ({}), guarda as ordens.
export function simularRodada(estado, entrantes, rnd, { desvio = {}, desvioP = {}, fixo = null, sprint = true, registro = null } = {}) {
  const { p } = estado;
  const n = entrantes.length;
  const base = entrantes.map((e) => {
    const dv = (desvio[e.equipe] ?? 0) + (desvioP[e.piloto] ?? 0);
    return { mq: prever(estado, e.piloto, e.equipe, 'q') + dv, mc: prever(estado, e.piloto, e.equipe, 'c') + dv, pAband: chanceAbandono(estado, e.piloto, e.equipe) };
  });
  const forma = base.map(() => normal(rnd));
  const idx = [...Array(n).keys()];

  // classificação: uma volta, com a forma do fim de semana
  const tq = base.map((b, i) => b.mq + p.sigmaQ * (RHO_Q * forma[i] + RHO_Q2 * normal(rnd)));
  const ordemQ = [...idx].sort((a, b) => tq[a] - tq[b]);

  const corrida = (ordemGrid, tipo) => {
    const grid = []; ordemGrid.forEach((i, k) => { grid[i] = k + 1; });
    const g = tipo === 'sprint' ? p.gradeSprint : p.gradeLonga;
    const mg = (n + 1) / 2;
    const fAband = tipo === 'sprint' ? 0.6 : 1;
    const ritmo = base.map((b, i) => b.mc + g * (grid[i] - mg) + p.sigmaC * (p.rho * forma[i] + Math.sqrt(1 - p.rho * p.rho) * normal(rnd)));
    const fora = base.map((b) => rnd() < b.pAband * fAband);
    const chegam = idx.filter((i) => !fora[i]).sort((a, b) => ritmo[a] - ritmo[b]);
    const ordem = [...chegam, ...idx.filter((i) => fora[i])];
    // volta mais rápida: o melhor ritmo puro (sem o grid) mais um ruído, entre os 10 primeiros
    let vr = -1, melhor = Infinity;
    for (const i of chegam.slice(0, 10)) {
      const t = base[i].mc + p.sigmaVR * normal(rnd);
      if (t < melhor) { melhor = t; vr = i; }
    }
    return { grid: ordemGrid, ordem, chegaram: chegam.length, vr };
  };

  const sp = sprint ? corrida([...ordemQ.slice(0, INVERTIDOS).reverse(), ...ordemQ.slice(INVERTIDOS)], 'sprint') : null;
  const longa = corrida(ordemQ, 'longa');
  if (fixo?.length) {
    const fx = fixo.map((d) => entrantes.findIndex((e) => e.piloto === d)).filter((i) => i >= 0);
    longa.ordem = [...fx, ...longa.ordem.filter((i) => !fx.includes(i))];
    longa.chegaram = Math.max(longa.chegaram, fx.length);
    if (!longa.ordem.slice(0, 10).includes(longa.vr)) longa.vr = longa.ordem[0];
  }

  // pontos de cada entrante na rodada
  const pontos = new Array(n).fill(0);
  pontos[ordemQ[0]] += PONTOS_POLE;
  longa.ordem.forEach((i, k) => { if (k < 10 && k < longa.chegaram) pontos[i] += PONTOS_LONGA[k]; });
  if (longa.vr >= 0) pontos[longa.vr] += PONTOS_VR;
  if (sp) {
    sp.ordem.forEach((i, k) => { if (k < 8 && k < sp.chegaram) pontos[i] += PONTOS_SPRINT[k]; });
    if (sp.vr >= 0) pontos[sp.vr] += PONTOS_VR;
  }
  if (registro) Object.assign(registro, { quali: ordemQ.map((i) => [i, +(tq[i] - tq[ordemQ[0]]).toFixed(3)]), sprint: sp, longa });
  return { pole: ordemQ[0], quali: ordemQ, sprint: sp, longa, pontos };
}

// Incerteza de começo de temporada: cada equipe e cada piloto ganham um desvio sorteado (o
// piloto com poucas sessões varia mais). `ajustes` = { equipe: % } do "e se".
export function sortearDesvios(estado, entrantes, rnd, feitos, ajustes) {
  const { p } = estado;
  const desvio = {}, desvioP = {};
  const encolhe = Math.sqrt(1 + feitos / 4);
  for (const t of new Set(entrantes.map((e) => e.equipe))) desvio[t] = (ajustes[t] ?? 0) + (p.sigma0 / encolhe) * normal(rnd);
  for (const e of entrantes) {
    const s = pilotoDe(estado, e.piloto).sessoes;
    desvioP[e.piloto] = (p.sigmaPiloto0 / Math.sqrt(1 + s / 15) / encolhe) * normal(rnd);
  }
  return { desvio, desvioP };
}

// Pontos já marcados na temporada (rodadas disputadas), por piloto e por equipe.
export function pontosReais(rodadas) {
  const pil = {}, eq = {}, vit = {};
  for (const r of rodadas.filter((x) => x.sessoes?.length)) {
    for (const s of r.sessoes) {
      for (const o of s.obs) {
        pil[o.piloto] = (pil[o.piloto] ?? 0) + o.pontos;
        eq[o.equipe] = (eq[o.equipe] ?? 0) + o.pontos;
        if (s.tipo === 'longa' && o.pos === 1 && o.situacao === 'finished') vit[o.piloto] = (vit[o.piloto] ?? 0) + 1;
      }
    }
  }
  return { pil, eq, vit };
}

const zeros = (n) => new Array(n).fill(0);

// Temporada inteira. `rodadas` = as da temporada (as disputadas têm `sessoes`), `entrantes` =
// grid para as que faltam. `escolhas` = { idRodada: [piloto1, piloto2, ...] } (corrida longa);
// `ajustes` = { equipe: % } (negativo = mais rápida). Com `rastro: true` (use n = 1), devolve
// também `rastro`: uma temporada sorteada rodada a rodada, para a seção "Uma temporada".
export function simularTemporada(estado, rodadas, entrantes, { n = 10000, semente = 2027, escolhas = {}, ajustes = {}, rastro = false } = {}) {
  if (rastro) {
    const r = sortearTemporada(estado, rodadas, entrantes, { semente, escolhas, ajustes });
    return { ...simularTemporada(estado, rodadas, entrantes, { n, semente, escolhas, ajustes }), rastro: r };
  }
  const rnd = mulberry32(semente);
  const nP = entrantes.length;
  const equipes = [...new Set(entrantes.map((e) => e.equipe))];
  const idxE = Object.fromEntries(equipes.map((t, i) => [t, i]));
  const eqDe = entrantes.map((e) => idxE[e.equipe]);
  const feitas = rodadas.filter((r) => r.sessoes?.length);
  const futuras = rodadas.filter((r) => !r.sessoes?.length);
  const reais = pontosReais(feitas);
  const ptsBase = entrantes.map((e) => reais.pil[e.piloto] ?? 0);
  const vitBase = entrantes.map((e) => reais.vit[e.piloto] ?? 0);
  const ptsEqBase = equipes.map((t) => reais.eq[t] ?? 0);

  const nG = futuras.length;
  const gp = futuras.map(() => ({ vit: zeros(nP), pod: zeros(nP), pts: zeros(nP), pole: zeros(nP), sprint: zeros(nP), posMedia: zeros(nP), aband: 0 }));
  const posCamp = entrantes.map(() => zeros(nP));
  const posCampE = equipes.map(() => zeros(equipes.length));
  const somaPts = zeros(nP), somaVit = zeros(nP), somaPtsE = zeros(equipes.length);

  for (let s = 0; s < n; s++) {
    const { desvio, desvioP } = sortearDesvios(estado, entrantes, rnd, feitas.length, ajustes);
    const pts = ptsBase.slice(), vit = vitBase.slice(), ptsE = ptsEqBase.slice();
    for (let g = 0; g < nG; g++) {
      const r = futuras[g];
      for (const t of equipes) desvio[t] += estado.p.sigmaDeriva * normal(rnd);
      for (const e of entrantes) desvioP[e.piloto] += estado.p.sigmaDerivaPiloto * normal(rnd);
      const x = simularRodada(estado, entrantes, rnd, { desvio, desvioP, fixo: escolhas[r.id], sprint: r.sprint !== false });
      const G = gp[g];
      G.pole[x.pole]++;
      if (x.sprint) G.sprint[x.sprint.ordem[0]]++;
      G.aband += nP - x.longa.chegaram;
      x.longa.ordem.forEach((i, pos) => {
        G.posMedia[i] += pos + 1;
        if (pos === 0) { G.vit[i]++; vit[i]++; }
        if (pos < 3) G.pod[i]++;
        if (pos < 10 && pos < x.longa.chegaram) G.pts[i]++;
      });
      for (let i = 0; i < nP; i++) { pts[i] += x.pontos[i]; ptsE[eqDe[i]] += x.pontos[i]; }
    }
    const ordem = [...Array(nP).keys()].sort((a, b) => pts[b] - pts[a] || vit[b] - vit[a] || rnd() - 0.5);
    ordem.forEach((i, pos) => posCamp[i][pos]++);
    const ordemE = [...equipes.keys()].sort((a, b) => ptsE[b] - ptsE[a] || rnd() - 0.5);
    ordemE.forEach((t, pos) => posCampE[t][pos]++);
    for (let i = 0; i < nP; i++) { somaPts[i] += pts[i]; somaVit[i] += vit[i]; }
    for (let t = 0; t < equipes.length; t++) somaPtsE[t] += ptsE[t];
  }

  const f = (x) => x / n;
  return {
    n,
    pilotos: entrantes.map((e, i) => ({
      piloto: e.piloto, equipe: e.equipe, pontos_atuais: ptsBase[i], vitorias_atuais: vitBase[i],
      pontos: f(somaPts[i]), vitorias: f(somaVit[i]), titulo: f(posCamp[i][0]),
      top3: f(posCamp[i][0] + posCamp[i][1] + posCamp[i][2]), posicoes: posCamp[i].map(f)
    })),
    equipes: equipes.map((t, i) => ({ equipe: t, pontos_atuais: ptsEqBase[i], pontos: f(somaPtsE[i]), titulo: f(posCampE[i][0]), posicoes: posCampE[i].map(f) })),
    rodadas: futuras.map((r, g) => ({
      id: r.id, abandonos: f(gp[g].aband),
      pilotos: entrantes.map((e, i) => ({
        piloto: e.piloto, vitoria: f(gp[g].vit[i]), podio: f(gp[g].pod[i]), pontos: f(gp[g].pts[i]),
        pole: f(gp[g].pole[i]), sprint: f(gp[g].sprint[i]), pos_media: f(gp[g].posMedia[i])
      }))
    }))
  };
}

// Uma temporada sorteada, rodada a rodada: pole, vencedor da sprint, pódio da longa e
// abandonos de cada rodada que falta, e a classificação final que sai dela.
export function sortearTemporada(estado, rodadas, entrantes, { semente = 1, escolhas = {}, ajustes = {} } = {}) {
  const rnd = mulberry32(semente);
  const feitas = rodadas.filter((r) => r.sessoes?.length);
  const reais = pontosReais(feitas);
  const pts = {}, vit = {}, pod = {}, ptsE = {};
  for (const e of entrantes) { pts[e.piloto] = reais.pil[e.piloto] ?? 0; vit[e.piloto] = reais.vit[e.piloto] ?? 0; pod[e.piloto] = 0; ptsE[e.equipe] = reais.eq[e.equipe] ?? 0; }
  const { desvio, desvioP } = sortearDesvios(estado, entrantes, rnd, feitas.length, ajustes);
  const id = (i) => entrantes[i].piloto;
  const lista = [];
  for (const r of rodadas.filter((x) => !x.sessoes?.length)) {
    for (const t of Object.keys(desvio)) desvio[t] += estado.p.sigmaDeriva * normal(rnd);
    for (const e of entrantes) desvioP[e.piloto] += estado.p.sigmaDerivaPiloto * normal(rnd);
    const x = simularRodada(estado, entrantes, rnd, { desvio, desvioP, fixo: escolhas[r.id], sprint: r.sprint !== false });
    x.pontos.forEach((v, i) => { pts[id(i)] += v; ptsE[entrantes[i].equipe] += v; });
    vit[id(x.longa.ordem[0])]++;
    x.longa.ordem.slice(0, 3).forEach((i) => { pod[id(i)]++; });
    lista.push({
      id: r.id, pole: id(x.pole), sprint: x.sprint ? x.sprint.ordem.slice(0, 3).map(id) : null, podio: x.longa.ordem.slice(0, 3).map(id),
      abandonos: x.longa.ordem.slice(x.longa.chegaram).map(id), vr: x.longa.vr >= 0 ? id(x.longa.vr) : null
    });
  }
  return {
    rodadas: lista,
    pilotos: entrantes.map((e) => ({ piloto: e.piloto, equipe: e.equipe, pontos: pts[e.piloto], vitorias: vit[e.piloto], podios: pod[e.piloto] }))
      .sort((a, b) => b.pontos - a.pontos || b.vitorias - a.vitorias),
    equipes: Object.entries(ptsE).map(([equipe, pontos]) => ({ equipe, pontos })).sort((a, b) => b.pontos - a.pontos)
  };
}

// Um fim de semana sorteado para a tela: a classificação (diferença para a pole, em % da
// volta), a sprint com o grid invertido e a corrida longa, com os pilotos pelos ids.
export function rodadaSorteada(estado, entrantes, { semente = 1, ajustes = {} } = {}) {
  const rnd = mulberry32(semente);
  const { desvio, desvioP } = sortearDesvios(estado, entrantes, rnd, 0, ajustes);
  const reg = {};
  simularRodada(estado, entrantes, rnd, { desvio, desvioP, registro: reg });
  const id = (i) => entrantes[i].piloto;
  const corrida = (c) => c && { grid: c.grid.map(id), ordem: c.ordem.map(id), chegaram: c.chegaram, vr: c.vr >= 0 ? id(c.vr) : null };
  return { quali: reg.quali.map(([i, g]) => [id(i), g]), sprint: corrida(reg.sprint), longa: corrida(reg.longa) };
}
