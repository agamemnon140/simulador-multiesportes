// Corrida ao Torneio de Candidatos de 2028 (regulamento da FIDE de julho de 2026): oito vagas,
// duas por caminho, preenchidas ao longo de 2027.
//
//   A. Grand Swiss 2027          1º e 2º
//   B. Total Chess Tour 2026-27  os dois primeiros da classificação final
//   C. Copa do Mundo 2027        os dois finalistas
//   D. FIDE Circuit 2026-27      os dois mais bem colocados ainda não classificados
//
// O campeão mundial (em 1º de maio de 2027) não ocupa vaga; quem já tem vaga também não. A vaga
// passa ao seguinte do mesmo evento (3º do Grand Swiss, 3º do Total Chess, 3º da Copa) e, nos
// casos que o regulamento manda, ao Circuit. Os caminhos são resolvidos na ordem do regulamento.
//
// Cada simulação sorteia uma força verdadeira por jogador e ritmo (rating + desvio), joga a Copa
// (mata-mata), o Grand Swiss (suíço de 11 rodadas), as três etapas do Total Chess e projeta o
// Circuit, preenche as vagas e, por fim, joga o próprio Candidates (todos contra todos em dois
// turnos, com playoff).
import { mulberry32, normal } from '../rng.mjs';
import { probs, sortear } from './modelo.mjs';
import { emparelharSuico, classificar } from './torneio.mjs';

export const PARAMETROS = {
  copa: 128,          // chave simulada da Copa do Mundo (os 128 de maior rating)
  suico: 100,         // campo do Grand Swiss (os 100 de maior rating)
  suicoRodadas: 11,
  totalChess: 24,     // jogadores por etapa do Total Chess
  circuitoRuido: 0.6, // desvio (log) do ritmo de pontos do Circuit em 2027
  minimoClassico: 10, // partidas clássicas no último ano para entrar no campo da Copa e do Grand Swiss
  minimoTotal: 10     // partidas nos três ritmos no último ano para o Total Chess
};

// Uma partida no ritmo dado entre a e b (a de brancas); devolve os pontos de a.
const jogar = (F, modelos, ritmo, a, b, rnd) => sortear(probs(modelos[ritmo], F[ritmo][a], F[ritmo][b]), rnd);

// Mini-match de mata-mata: duas clássicas, depois pares de rápidas, de blitz e Armagedom.
export function miniMatch(F, modelos, a, b, rnd, ritmos = ['classico', 'rapido', 'blitz']) {
  for (const ritmo of ritmos) {
    const pa = jogar(F, modelos, ritmo, a, b, rnd) + (1 - jogar(F, modelos, ritmo, b, a, rnd));
    if (pa > 1) return [a, b];
    if (pa < 1) return [b, a];
  }
  const r = jogar(F, modelos, 'blitz', a, b, rnd); // Armagedom: empate é das pretas
  return r === 1 ? [a, b] : [b, a];
}

// Chave de mata-mata com cabeças de chave (1 × último). Devolve a ordem final: campeão, vice,
// 3º e 4º (disputa de 3º lugar), depois os eliminados de cada fase, do mais tarde ao mais cedo.
export function mataMata(ids, F, modelos, rnd) {
  let n = 1;
  while (n < ids.length) n *= 2;
  const semente = (k) => (k <= 1 ? [0] : semente(k / 2).flatMap((i) => [i, k - 1 - i]));
  let vivos = semente(n).map((i) => ids[i] ?? null);
  const fora = [];
  let semis = null;
  while (vivos.length > 2) {
    const prox = [], perderam = [];
    for (let i = 0; i < vivos.length; i += 2) {
      const [a, b] = [vivos[i], vivos[i + 1]];
      if (a == null || b == null) { prox.push(a ?? b); continue; }
      const [v, d] = miniMatch(F, modelos, a, b, rnd);
      prox.push(v); perderam.push(d);
    }
    if (prox.length === 2) semis = perderam;
    else fora.unshift(...perderam);
    vivos = prox;
  }
  const [campeao, vice] = miniMatch(F, modelos, vivos[0], vivos[1], rnd);
  const terceiro = semis ? miniMatch(F, modelos, semis[0], semis[1], rnd) : [];
  return [campeao, vice, ...terceiro, ...fora];
}

// Suíço de uma simulação (força fixa da simulação); devolve a ordem final.
export function suico(ids, F, modelos, rnd, rodadas) {
  const m = ids.length;
  const rt = ids.map((i) => F.rating[i]);
  const forca = (ritmo) => ids.map((i) => F[ritmo][i]);
  const pts = new Float64Array(m), feitos = [];
  for (let r = 0; r < rodadas; r++) {
    for (const [b, p] of emparelharSuico(m, pts, rt, feitos)) {
      const x = jogar(F, modelos, 'classico', ids[b], ids[p], rnd);
      pts[b] += x; pts[p] += 1 - x; feitos.push([b, p, x]);
    }
  }
  return classificar({ formato: 'suico' }, pts, feitos, rnd, forca, modelos).map((i) => ids[i]);
}

// Pontos do Total Chess por chave de mata-mata (KO1 a KO6) e colocação (regulamento).
export const PONTOS_TC = [[30, 24, 22, 20], [20, 18, 17, 16], [16, 14, 13, 12], [12, 11, 10, 9], [9, 8, 7, 6], [6, 5, 4, 3]];

// Uma etapa do Total Chess: quatro grupos de seis (todos contra todos em dois turnos, clássico
// rápido; vitória 3, empate 1), e o n-ésimo de cada grupo vai à chave KOn de quatro.
export function etapaTotalChess(ids, F, modelos, rnd) {
  const grupos = [[], [], [], []];
  ids.forEach((id, i) => grupos[[0, 1, 2, 3, 3, 2, 1, 0][i % 8]].push(id)); // serpentina por rating
  const porPos = [[], [], [], [], [], []];
  for (const g of grupos) {
    const pts = new Map(g.map((x) => [x, 0]));
    for (let a = 0; a < g.length; a++) {
      for (let b = a + 1; b < g.length; b++) {
        for (const [x, y] of [[g[a], g[b]], [g[b], g[a]]]) {
          const r = jogar(F, modelos, 'rapido', x, y, rnd);
          pts.set(x, pts.get(x) + (r === 1 ? 3 : r === 0.5 ? 1 : 0));
          pts.set(y, pts.get(y) + (r === 0 ? 3 : r === 0.5 ? 1 : 0));
        }
      }
    }
    [...g].sort((x, y) => pts.get(y) - pts.get(x) || rnd() - 0.5).forEach((x, i) => porPos[i].push(x));
  }
  const pontos = new Map();
  porPos.forEach((ko, k) => {
    if (ko.length < 4) { ko.forEach((x) => pontos.set(x, PONTOS_TC[k][3])); return; }
    const [s1, s2] = [miniMatch(F, modelos, ko[0], ko[3], rnd, ['rapido', 'blitz']), miniMatch(F, modelos, ko[1], ko[2], rnd, ['rapido', 'blitz'])];
    const [v, vice] = miniMatch(F, modelos, s1[0], s2[0], rnd, ['rapido', 'blitz']);
    const [t3, t4] = miniMatch(F, modelos, s1[1], s2[1], rnd, ['rapido', 'blitz']);
    [v, vice, t3, t4].forEach((x, i) => pontos.set(x, PONTOS_TC[k][i]));
  });
  return pontos;
}

function poissonSimples(l, rnd) {
  if (l <= 0) return 0;
  const L = Math.exp(-l);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}

// Simula a corrida inteira n vezes.
//   jogadores: [{ id, classico, rapido, blitz, circuito, ritmoCircuito, jogosClassico, jogosTotal,
//                sigma: { classico, rapido, blitz }, parada }] (ratings, pontos, atividade)
//   ctx: { campeao, ausentes, sigma: {classico, rapido, blitz}, modelos }
export function simularCorrida(jogadores, ctx, { n = 2000, semente = 20280401 } = {}) {
  const rnd = mulberry32(semente);
  const P = { ...PARAMETROS, ...(ctx.parametros ?? {}) };
  const m = jogadores.length;
  const ids = jogadores.map((_, i) => i);
  const excluido = (i) => jogadores[i].id === ctx.campeao || ctx.ausentes?.includes(jogadores[i].id);
  // candidatos a cada campo, por rating, só entre quem jogou o mínimo no último ano; a cada
  // simulação sai quem parou de jogar
  const ativoCl = (i) => (jogadores[i].jogosClassico ?? Infinity) >= P.minimoClassico;
  const ativoTot = (i) => (jogadores[i].jogosTotal ?? Infinity) >= P.minimoTotal;
  const porRating = ids.filter((i) => +jogadores[i].classico && !excluido(i) && ativoCl(i)).sort((a, b) => jogadores[b].classico - jogadores[a].classico);
  const combinado = (i) => (+jogadores[i].classico + +jogadores[i].rapido + +jogadores[i].blitz) / 3;
  const porCombinado = ids.filter((i) => +jogadores[i].rapido && +jogadores[i].blitz && +jogadores[i].classico && jogadores[i].id !== ctx.campeao && ativoTot(i))
    .sort((a, b) => combinado(b) - combinado(a));
  const parou = new Uint8Array(m);
  const naoParou = (i) => !parou[i];

  const conta = { A: new Float64Array(m), B: new Float64Array(m), C: new Float64Array(m), D: new Float64Array(m), total: new Float64Array(m), vence: new Float64Array(m) };
  const F = { classico: new Float64Array(m), rapido: new Float64Array(m), blitz: new Float64Array(m), rating: new Float64Array(m) };

  for (let s = 0; s < n; s++) {
    for (const r of ['classico', 'rapido', 'blitz']) {
      for (let i = 0; i < m; i++) F[r][i] = (+jogadores[i][r] || 2400) + (jogadores[i].sigma?.[r] ?? ctx.sigma[r]) * normal(rnd);
    }
    for (let i = 0; i < m; i++) { F.rating[i] = +jogadores[i].classico || 0; parou[i] = rnd() < (jogadores[i].parada ?? 0) ? 1 : 0; }
    const campoCopa = porRating.filter(naoParou).slice(0, P.copa);
    const campoSuico = porRating.filter(naoParou).slice(0, P.suico);
    const campoTC = porCombinado.filter(naoParou).slice(0, P.totalChess);

    const copa = mataMata(campoCopa, F, ctx.modelos, rnd);
    const gs = suico(campoSuico, F, ctx.modelos, rnd, P.suicoRodadas);
    const tc = new Map();
    for (let e = 0; e < 3; e++) {
      for (const [x, p] of etapaTotalChess(campoTC, F, ctx.modelos, rnd)) tc.set(x, (tc.get(x) ?? 0) + p);
    }
    // final do Total Chess: os 4 de mais pontos; semifinais 1×4 e 2×3, final
    const top4 = [...tc.keys()].sort((a, b) => tc.get(b) - tc.get(a) || rnd() - 0.5).slice(0, 4);
    const [sA, sB] = [miniMatch(F, ctx.modelos, top4[0], top4[3], rnd, ['classico', 'rapido', 'blitz']), miniMatch(F, ctx.modelos, top4[1], top4[2], rnd, ['classico', 'rapido', 'blitz'])];
    const finalTC = miniMatch(F, ctx.modelos, sA[0], sB[0], rnd, ['classico', 'rapido', 'blitz']);
    const ordemTC = [...finalTC, ...[sA[1], sB[1]].sort((a, b) => tc.get(b) - tc.get(a)),
      ...[...tc.keys()].filter((x) => !top4.includes(x)).sort((a, b) => tc.get(b) - tc.get(a))];
    // Circuit: pontos atuais + ritmo de 2026 sorteado para 2027
    // Circuit: só conta quem chega ao mínimo de 8 eventos no ciclo (regulamento)
    const circ = ids.filter((i) => jogadores[i].circuito > 0 &&
      (jogadores[i].eventosCircuito ?? 8) + (parou[i] ? 0 : poissonSimples(jogadores[i].eventosFaltam ?? 0, rnd)) >= 8)
      .map((i) => [i, jogadores[i].circuito + (parou[i] ? 0 : 1) * jogadores[i].ritmoCircuito * Math.exp(P.circuitoRuido * normal(rnd) - P.circuitoRuido ** 2 / 2)])
      .sort((a, b) => b[1] - a[1]).map(([i]) => i);

    const vagas = new Map();
    const livre = (i) => i !== undefined && !vagas.has(i) && !excluido(i);
    const doCircuito = () => circ.find(livre);
    const dar = (i, via) => { if (i !== undefined && livre(i)) vagas.set(i, via); };
    // A: Grand Swiss — 1º e 2º, descendo na classificação se preciso
    gs.filter(livre).slice(0, 2).forEach((i) => dar(i, 'A'));
    // B e C: dois primeiros; vaga recusada vai ao 3º do evento ou ao Circuit
    for (const [via, ordem] of [['B', ordemTC], ['C', copa]]) {
      const [x, y, terceiro] = ordem;
      const ok = [x, y].filter(livre);
      ok.forEach((i) => dar(i, via));
      if (ok.length === 1) dar(livre(terceiro) ? terceiro : doCircuito(), via);
      if (ok.length === 0) { dar(ordem.find(livre), via); dar(doCircuito(), via); }
    }
    // D: Circuit
    for (let k = 0; k < 2; k++) dar(doCircuito(), 'D');

    const cand = [...vagas.keys()];
    for (const [i, via] of vagas) { conta[via][i]++; conta.total[i]++; }
    // o Candidates: todos contra todos em dois turnos, playoff no empate em 1º
    const pts = new Float64Array(cand.length), feitos = [];
    for (let a = 0; a < cand.length; a++) {
      for (let b = a + 1; b < cand.length; b++) {
        for (const [x, y] of [[a, b], [b, a]]) {
          const r = jogar(F, ctx.modelos, 'classico', cand[x], cand[y], rnd);
          pts[x] += r; pts[y] += 1 - r; feitos.push([x, y, r]);
        }
      }
    }
    const forca = (ritmo) => cand.map((i) => F[ritmo][i]);
    const ordem = classificar({ formato: 'todos', playoff: true }, pts, feitos, rnd, forca, ctx.modelos);
    conta.vence[cand[ordem[0]]]++;
  }

  return jogadores.map((j, i) => ({
    id: j.id, total: conta.total[i] / n, vence: conta.vence[i] / n,
    grand_swiss: conta.A[i] / n, total_chess: conta.B[i] / n, copa: conta.C[i] / n, circuito: conta.D[i] / n
  }));
}
