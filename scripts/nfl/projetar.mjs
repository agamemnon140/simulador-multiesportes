// Projeção da NFL: replay de 1999 até hoje, Monte Carlo do que falta da temporada e o que a
// tela precisa (inclusive o estado do modelo, para o "e se" no navegador).
import { readFileSync } from 'node:fs';
import { prepararJogos, prepararQbs } from '../../engine/nfl/dados.mjs';
import { replay } from '../../engine/nfl/replay.mjs';
import { simularTemporada } from '../../engine/nfl/temporada.mjs';
import { valorQb, ajusteQb, diferenca, probElo } from '../../engine/nfl/modelo.mjs';
import { nome, SIGLAS, conf, divisao } from '../../engine/nfl/times.mjs';
import { montarTabela, semear } from '../../engine/nfl/desempate.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

const ler = (f) => readFileSync(new URL(`../../data/nfl/${f}`, import.meta.url), 'utf8');

// Datas de corte para preencher a evolução do passado: cada terça-feira da temporada corrente
// até hoje (a rodada da NFL vai de quinta a segunda).
export function datasDeCorte() {
  const jogos = prepararJogos(ler('jogos.csv'));
  const t = Math.max(...jogos.map((j) => j.temporada));
  const daT = jogos.filter((j) => j.temporada === t && j.placar_casa !== null);
  if (!daT.length) return [];
  const out = [];
  const d = new Date(`${daT[0].data}T12:00:00Z`);
  while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
  const fim = daT.at(-1).data;
  for (; d.toISOString().slice(0, 10) <= fim; d.setUTCDate(d.getUTCDate() + 7)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// ate: trata como não disputado tudo de `ate` em diante (para a evolução do passado).
export function projetar({ n = 20000, ate = null } = {}) {
  let jogos = prepararJogos(ler('jogos.csv'));
  if (ate) jogos = jogos.map((j) => (j.data >= ate ? { ...j, placar_casa: null, placar_fora: null } : j));
  const qbs = prepararQbs(ler('qbs.csv'));
  const { estado } = replay(jogos, qbs);
  const temporada = estado.temporada;
  const daTemporada = jogos.filter((j) => j.temporada === temporada);
  const sim = simularTemporada(estado, daTemporada, { n, impacto: !ate });
  const disputados = daTemporada.filter((j) => j.placar_casa !== null);
  const ultimo = disputados.at(-1)?.data ?? null;

  // QB titular previsto: o do próximo jogo do time; sem próximo jogo, o do último.
  const titular = {};
  for (const j of daTemporada) {
    if (j.placar_casa !== null) { titular[j.casa] = [j.qb_casa_id, j.qb_casa]; titular[j.fora] = [j.qb_fora_id, j.qb_fora]; }
  }
  for (const j of [...daTemporada].reverse()) {
    if (j.placar_casa === null) { titular[j.casa] = [j.qb_casa_id, j.qb_casa]; titular[j.fora] = [j.qb_fora_id, j.qb_fora]; }
  }

  const recorde = {};
  for (const j of disputados.filter((x) => x.tipo === 'REG')) {
    for (const [t, m] of [[j.casa, j.placar_casa - j.placar_fora], [j.fora, j.placar_fora - j.placar_casa]]) {
      const r = (recorde[t] ??= { v: 0, d: 0, e: 0, pp: 0, pc: 0 });
      if (m > 0) r.v++; else if (m < 0) r.d++; else r.e++;
    }
  }

  const times = sim.times.map((t) => {
    const [qbId, qbNome] = titular[t.time] ?? [];
    return {
      ...t, nome: nome(t.time), elo: estado.elo[t.time], recorde: recorde[t.time] ?? { v: 0, d: 0, e: 0 },
      qb: qbId ? { id: qbId, nome: qbNome, valor: valorQb(estado, qbId), ajuste: ajusteQb(estado, t.time, qbId) } : null
    };
  });

  const classificacao = montarClassificacao(disputados.filter((j) => j.tipo === 'REG'));

  const porId = Object.fromEntries(sim.proximos.map((p) => [p.id, p.prob_casa]));
  const travado = Object.fromEntries(sim.proximos.map((p) => [p.id, p.travado]));
  const proximos = daTemporada.filter((j) => j.placar_casa === null).map((j) => {
    // quem deve chegar ao jogo com o seed travado perde o desconto na proporção dessa chance
    const [tc, tf] = travado[j.id] ?? [0, 0];
    const diff = diferenca(estado, j, {}, { casa: tc * estado.p.travado, fora: tf * estado.p.travado });
    return {
      id: j.id, tipo: j.tipo, semana: j.semana, data: j.data, casa: j.casa, fora: j.fora,
      qb_casa: j.qb_casa, qb_fora: j.qb_fora, qb_casa_id: j.qb_casa_id, qb_fora_id: j.qb_fora_id,
      prob_elo: probElo(diff), linha_elo: Math.round(diff / estado.p.pontosPorElo * 2) / 2,
      prob_sim: porId[j.id] ?? null, travado: [tc, tf], linha_vegas: j.linha_vegas,
      impacto: sim.impacto?.[j.id] ?? null
    };
  });

  const resultados = disputados.map((j) => ({
    id: j.id, tipo: j.tipo, semana: j.semana, data: j.data, casa: j.casa, fora: j.fora,
    placar_casa: j.placar_casa, placar_fora: j.placar_fora
  }));

  // QBs com jogo nesta temporada ou na anterior, do melhor para o pior.
  const recentes = new Set();
  for (const j of jogos.filter((x) => x.temporada >= temporada - 1)) { recentes.add(j.qb_casa_id); recentes.add(j.qb_fora_id); }
  const tabelaQbs = Object.entries(estado.qb).filter(([id, q]) => recentes.has(id) && q.jogos >= 3)
    .map(([id, q]) => ({ id, nome: q.nome, time: q.time, valor: q.valor, jogos: q.jogos, relativo: q.valor - estado.liga }))
    .sort((a, b) => b.valor - a.valor);

  return {
    esporte: 'nfl', temporada, atualizado: ultimo, n: sim.n,
    times, classificacao, proximos, resultados, qbs: tabelaQbs,
    estado: { elo: estado.elo, timeQb: estado.timeQb, liga: estado.liga, p: estado.p,
      qb: Object.fromEntries(tabelaQbs.map((q) => [q.id, { valor: q.valor, nome: q.nome }])), temporada },
    jogos_temporada: daTemporada.map(({ id, tipo, semana, data, casa, fora, neutro, placar_casa, placar_fora, qb_casa_id, qb_fora_id }) =>
      ({ id, tipo, semana, data, casa, fora, neutro, placar_casa, placar_fora, qb_casa_id, qb_fora_id })),
    // o que entra no arquivo de previsões: jogos dos próximos 8 dias
    previsoes: proximos.filter((p) => p.data <= dataMais(ultimo ?? p.data, 8)).map((p) => ({ jogo: p.id, data_jogo: p.data, casa: p.casa, fora: p.fora, prob_casa: +p.prob_elo.toFixed(4) })),
    // o que entra na evolução: chance de playoffs e de título de cada time
    evolucao: Object.fromEntries(times.map((t) => [t.time, { playoffs: +t.playoffs.toFixed(4), titulo: +t.titulo.toFixed(4) }]))
  };
}

// Classificação de hoje: por divisão, com a campanha em casa, fora, na divisão e na
// conferência, pontos e sequência; e os seeds se a temporada acabasse hoje.
function montarClassificacao(disputados) {
  const lista = disputados.map((j) => ({ casa: j.casa, fora: j.fora, pc: j.placar_casa, pf: j.placar_fora }));
  const tab = montarTabela(lista);
  const { seeds, divs } = semear(tab, mulberry32(1));
  const linha = (t) => {
    const r = { time: t, nome: nome(t), v: 0, d: 0, e: 0, casa: [0, 0, 0], fora: [0, 0, 0], div: [0, 0, 0], conf: [0, 0, 0], pp: 0, pc: 0, seq: '' };
    const marcar = (arr, x) => { arr[x === 1 ? 0 : x === 0 ? 1 : 2]++; };
    const hist = [];
    for (const j of disputados) {
      if (j.casa !== t && j.fora !== t) continue;
      const mand = j.casa === t;
      const adv = mand ? j.fora : j.casa;
      const [a, b] = mand ? [j.placar_casa, j.placar_fora] : [j.placar_fora, j.placar_casa];
      const x = a > b ? 1 : a < b ? 0 : 0.5;
      if (x === 1) r.v++; else if (x === 0) r.d++; else r.e++;
      marcar(mand ? r.casa : r.fora, x);
      if (divisao(adv) === divisao(t)) marcar(r.div, x);
      if (conf(adv) === conf(t)) marcar(r.conf, x);
      r.pp += a; r.pc += b;
      hist.push(x === 1 ? 'V' : x === 0 ? 'D' : 'E');
    }
    let k = hist.length - 1;
    while (k > 0 && hist[k - 1] === hist.at(-1)) k--;
    r.seq = hist.length ? `${hist.at(-1)}${hist.length - k}` : '';
    r.pct = r.v + r.d + r.e ? (r.v + r.e / 2) / (r.v + r.d + r.e) : 0;
    for (const c of ['AFC', 'NFC']) { const i = seeds[c].indexOf(t); if (i >= 0 && i < 7) r.seed = i + 1; }
    return r;
  };
  return { divisoes: Object.fromEntries(Object.entries(divs).map(([d, l]) => [d, l.map(linha)])), seeds: { AFC: seeds.AFC.slice(0, 7), NFC: seeds.NFC.slice(0, 7) } };
}

function dataMais(d, dias) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return x.toISOString().slice(0, 10);
}
