// Monte Carlo da temporada da NFL: os jogos que faltam da temporada regular, seeds com os
// desempates oficiais e os playoffs (14 times, reclassificação na rodada divisional).
// O Elo anda dentro de cada simulação ("quente"), como no 538: uma derrota simulada na
// semana 16 pesa na semana 17 daquela mesma simulação.
import { normal, mulberry32 } from '../rng.mjs';
import { diferenca, probElo, atualizarElo } from './modelo.mjs';
import { montarTabela, semear } from './desempate.mjs';
import { SIGLAS, conf, divisao, DIVISOES } from './times.mjs';
import { criarImpacto } from '../impacto.mjs';
import { campanhaDe, copiarCampanha, encerrar, seedsTravados } from './travado.mjs';
import { travadosPorJogo } from './replay.mjs';

const PROB_EMPATE = 0.003;

// Sorteia a margem do mandante coerente com a probabilidade do Elo.
export function sortearMargem(e, diff, rnd, podeEmpatar) {
  if (podeEmpatar && rnd() < PROB_EMPATE) return 0;
  const casaVence = rnd() < probElo(diff);
  const mu = diff / e.p.pontosPorElo;
  for (let i = 0; i < 20; i++) {
    const m = Math.round(mu + e.p.dpMargem * normal(rnd));
    if (m !== 0 && (m > 0) === casaVence) return m;
  }
  return casaVence ? 3 : -3;
}

function copiaElo(e) {
  return { ...e, elo: { ...e.elo } };
}

// Um jogo simulado: devolve a margem do mandante e atualiza o Elo da simulação.
function jogar(e, j, rnd, escolhas, qbs, podeEmpatar, desconto = null) {
  const fixo = escolhas?.[j.id];
  const diff = diferenca(e, j, { casa: qbs?.[j.casa], fora: qbs?.[j.fora] }, desconto);
  let m;
  if (fixo === 'casa') m = Math.max(1, Math.abs(sortearMargem(e, Math.abs(diff), rnd, false)));
  else if (fixo === 'fora') m = -Math.max(1, Math.abs(sortearMargem(e, Math.abs(diff), rnd, false)));
  else if (fixo === 'empate') m = 0;
  else m = sortearMargem(e, diff, rnd, podeEmpatar);
  atualizarElo(e, j, m, diff);
  return m;
}

function playoffs(e, seeds, rnd, escolhas, qbs, res, rastro) {
  const jogo = (casa, fora, tipo, neutro = false) => {
    const j = { id: `PO_${tipo}_${casa}_${fora}`, casa, fora, tipo, neutro };
    const m = jogar(e, j, rnd, escolhas, qbs, false);
    if (rastro) rastro.push({ fase: tipo, casa, fora, margem: m, vencedor: m > 0 ? casa : fora });
    return m > 0 ? casa : fora;
  };
  const campeoes = {};
  for (const c of ['AFC', 'NFC']) {
    const s = seeds[c];
    const seed = (t) => s.indexOf(t);
    let vivos = [s[0], jogo(s[1], s[6], 'WC'), jogo(s[2], s[5], 'WC'), jogo(s[3], s[4], 'WC')];
    for (const t of vivos) res[t].divisional++;
    vivos.sort((a, b) => seed(a) - seed(b));
    vivos = [jogo(vivos[0], vivos[3], 'DIV'), jogo(vivos[1], vivos[2], 'DIV')].sort((a, b) => seed(a) - seed(b));
    for (const t of vivos) res[t].final_conf++;
    campeoes[c] = jogo(vivos[0], vivos[1], 'CON');
    res[campeoes[c]].super_bowl++;
  }
  const sb = jogo(campeoes.AFC, campeoes.NFC, 'SB', true);
  res[sb].titulo++;
  return sb;
}

// Só os playoffs, a partir de seeds escolhidos ({ AFC: [7 siglas], NFC: [7 siglas] }), com o Elo
// de agora: o simulador de chave da aba. escolhas fixa vencedores pelo id do jogo de playoff
// (PO_<fase>_<casa>_<fora>); qbs = QB titular de cada time.
export function simularPlayoffs(estado, seeds, { n = 20000, semente = 2027, escolhas = {}, qbs = {} } = {}) {
  const rnd = mulberry32(semente);
  const times = [...seeds.AFC, ...seeds.NFC];
  const res = Object.fromEntries(times.map((t) => [t, { divisional: 0, final_conf: 0, super_bowl: 0, titulo: 0 }]));
  for (let i = 0; i < n; i++) playoffs(copiaElo(estado), seeds, rnd, escolhas, qbs, res, null);
  return Object.fromEntries(times.map((t) => [t, Object.fromEntries(Object.entries(res[t]).map(([k, v]) => [k, v / n]))]));
}

// Chance do mandante num jogo de playoff, com o Elo de agora.
export function probPlayoff(estado, casa, fora, tipo, qbs = {}) {
  return probElo(diferenca(estado, { casa, fora, tipo, neutro: tipo === 'SB' }, { casa: qbs[casa], fora: qbs[fora] }));
}

// jogos: todos os jogos da temporada corrente (disputados e não). opcoes.escolhas fixa
// vencedores ({ id: 'casa' | 'fora' | 'empate' }); opcoes.qbs troca o QB titular por time.
// Com `rastro: true` devolve também a última temporada sorteada inteira (jogos, tabela final,
// seeds e mata-mata), para a seção "Uma temporada". Com `impacto: true` devolve, para cada jogo
// que falta, a chance de playoffs, título de divisão e bye dos times mais afetados em cada
// resultado (engine/impacto.mjs).
export function simularTemporada(estado, jogos, { n = 10000, semente = 2027, escolhas = {}, qbs = {}, rastro: querRastro = false, impacto: querImpacto = false } = {}) {
  const rnd = mulberry32(semente);
  // QB titular dos jogos sem QB anunciado (todos depois do próximo, e os playoffs): o último
  // titular conhecido do time, como na tela. Sem isso o jogo usava a média de QB do time, e um
  // reserva que assumiu de vez (ou um titular que voltou) não contava.
  // Quem jogou só porque o time já tinha o seed travado não vira titular: nos playoffs volta o de
  // sempre.
  const ultimo = {}, qbDoJogo = {};
  const travadosAntes = travadosPorJogo(jogos);
  for (const j of [...jogos].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))) {
    for (const [t, qb] of [[j.casa, j.qb_casa_id], [j.fora, j.qb_fora_id]]) {
      if (!qb) continue;
      if (travadosAntes[j.id]?.has(t) && ultimo[t] && qb !== ultimo[t]) { (qbDoJogo[j.id] ??= {})[t] = qb; continue; }
      ultimo[t] = qb;
    }
  }
  const trocados = qbs;
  qbs = { ...ultimo, ...qbs };
  const reg = jogos.filter((j) => j.tipo === 'REG');
  const feitos = reg.filter((j) => j.placar_casa !== null).map((j) => ({ casa: j.casa, fora: j.fora, pc: j.placar_casa, pf: j.placar_fora }));
  const faltam = reg.filter((j) => j.placar_casa === null);
  const res = {};
  for (const t of SIGLAS) {
    res[t] = { vitorias: 0, divisao: 0, playoffs: 0, bye: 0, seeds: Array(7).fill(0), divisional: 0, final_conf: 0, super_bowl: 0, titulo: 0, posDiv: Array(4).fill(0) };
  }
  const campanha = campanhaDe(reg);
  const pTravado = Object.fromEntries(faltam.map((j) => [j.id, [0, 0]]));
  // QBs e desconto de um jogo com um time travado: reserva já anunciado tem o próprio valor e o
  // desconto menor; sem anúncio, conta o titular com o desconto cheio.
  const doTravado = (j, trav) => {
    const r = qbDoJogo[j.id], q = { ...qbs };
    const lado = (t) => {
      if (!trav.has(t)) return 0;
      if (r?.[t] && !trocados[t]) { q[t] = r[t]; return estado.p.travadoQb ?? 0; }
      return estado.p.travado ?? 0;
    };
    return { desconto: { casa: lado(j.casa), fora: lado(j.fora) }, qbs: q };
  };
  const jogosProb = Object.fromEntries(faltam.map((j) => [j.id, 0]));
  let rastro = null;
  const imp = querImpacto ? criarImpacto(faltam.map((j) => j.id), SIGLAS, ['playoffs', 'divisao', 'bye'], 2) : null;

  for (let i = 0; i < n; i++) {
    const e = copiaElo(estado);
    const resultados = [...feitos];
    const sorteados = querRastro ? [] : null;
    const camp = copiarCampanha(campanha);
    let semana = null, trav = null;
    for (const j of faltam) {
      if (j.semana !== semana) { semana = j.semana; trav = seedsTravados(camp); }
      let desconto = null, qbsJogo = qbs;
      if (trav.has(j.casa) || trav.has(j.fora)) {
        if (trav.has(j.casa)) pTravado[j.id][0]++;
        if (trav.has(j.fora)) pTravado[j.id][1]++;
        ({ desconto, qbs: qbsJogo } = doTravado(j, trav));
      }
      const m = jogar(e, j, rnd, escolhas, qbsJogo, true, desconto);
      encerrar(camp, j.casa, j.fora, m);
      if (m > 0) jogosProb[j.id]++; else if (m === 0) jogosProb[j.id] += 0.5;
      if (imp && m !== 0) imp.resultado(j.id, m > 0 ? 0 : 1);
      resultados.push({ casa: j.casa, fora: j.fora, pc: Math.max(m, 0), pf: Math.max(-m, 0) });
      if (sorteados) sorteados.push({ id: j.id, semana: j.semana, casa: j.casa, fora: j.fora, margem: m });
    }
    const tab = montarTabela(resultados);
    const { seeds, divs } = semear(tab, rnd);
    for (const t of SIGLAS) res[t].vitorias += tab[t].v + tab[t].e / 2;
    for (const d of DIVISOES) divs[d].forEach((t, k) => { res[t].posDiv[k]++; });
    for (const c of ['AFC', 'NFC']) {
      seeds[c].slice(0, 7).forEach((t, k) => {
        res[t].seeds[k]++;
        res[t].playoffs++;
        if (k < 4) res[t].divisao++;
        if (k === 0) res[t].bye++;
        if (imp) {
          imp.valor(t, 'playoffs');
          if (k < 4) imp.valor(t, 'divisao');
          if (k === 0) imp.valor(t, 'bye');
        }
      });
    }
    if (imp) imp.fechar();
    const mm = querRastro ? [] : null;
    const campeao = playoffs(e, seeds, rnd, escolhas, qbs, res, mm);
    if (querRastro) {
      rastro = {
        jogos: sorteados, mata_mata: mm, campeao, seeds,
        tabela: Object.fromEntries(SIGLAS.map((t) => [t, { v: tab[t].v, d: tab[t].d, e: tab[t].e, saldo: tab[t].saldo }])),
        divisoes: divs
      };
    }
  }

  const times = SIGLAS.map((t) => {
    const r = res[t];
    return {
      time: t, conf: conf(t), divisao: divisao(t),
      vitorias: r.vitorias / n,
      divisao_p: r.divisao / n, playoffs: r.playoffs / n, bye: r.bye / n,
      seeds: r.seeds.map((x) => x / n), pos_divisao: r.posDiv.map((x) => x / n),
      divisional: r.divisional / n, final_conf: r.final_conf / n, super_bowl: r.super_bowl / n, titulo: r.titulo / n
    };
  });
  const proximos = faltam.map((j) => ({ id: j.id, prob_casa: jogosProb[j.id] / n, travado: pTravado[j.id].map((x) => x / n) }));
  const impacto = imp ? imp.resumir({ participantes: Object.fromEntries(faltam.map((j) => [j.id, [j.casa, j.fora]])) }) : null;
  return { n, times, proximos, rastro, impacto };
}
