// Projeção da NBA: replay desde 2005, força dos jogadores com a lista de lesões de agora e
// Monte Carlo do resto da temporada, play-in e playoffs.
import { readFileSync, readdirSync } from 'node:fs';
import { prepararJogos, prepararLinhas } from '../../engine/nba/dados.mjs';
import { replay, ehFinalDaCopa } from '../../engine/nba/replay.mjs';
import { simularTemporada } from '../../engine/nba/temporada.mjs';
import { diferenca, probElo, eloDe } from '../../engine/nba/modelo.mjs';
import { rotacao, nota } from '../../engine/nba/jogadores.mjs';
import { confDaSigla } from '../../engine/nba/times.mjs';
import { dataDeVolta } from '../../engine/nba/lesoes.mjs';

const DIR = new URL('../../data/nba/', import.meta.url);
const ler = (f) => readFileSync(new URL(f, DIR), 'utf8');

// Datas de corte para a evolução do passado: cada segunda-feira da temporada até hoje.
export function datasDeCorte() {
  const jogos = prepararJogos(ler('jogos.csv'));
  const t = Math.max(...jogos.map((j) => j.temporada));
  const daT = jogos.filter((j) => j.temporada === t && j.placar_casa !== null);
  if (!daT.length) return [];
  const out = [];
  const d = new Date(`${daT[0].data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  for (; d.toISOString().slice(0, 10) <= daT.at(-1).data; d.setUTCDate(d.getUTCDate() + 7)) out.push(d.toISOString().slice(0, 10));
  return out;
}

// ate: trata como não disputado tudo de `ate` em diante (para a evolução do passado). Nesse
// caso a lista de lesões de hoje não se aplica e fica vazia.
export function projetar({ n = 10000, ate = null } = {}) {
  let jogos = prepararJogos(ler('jogos.csv'));
  if (ate) jogos = jogos.map((j) => (j.data >= ate ? { ...j, placar_casa: null, placar_fora: null } : j));
  const linhas = prepararLinhas(readdirSync(new URL('jogadores/', DIR)).filter((f) => f.endsWith('.csv')).map((f) => ler(`jogadores/${f}`)));
  const coef = JSON.parse(ler('coeficientes.json'));
  const timesInfo = JSON.parse(ler('times.json'));
  const { lesoes, atualizado: lesoesEm } = ate ? { lesoes: [], atualizado: null } : JSON.parse(ler('lesoes.json'));

  const temporada = Math.max(...jogos.map((j) => j.temporada));
  const daTemporada = jogos.filter((j) => j.temporada === temporada);
  const confTodos = Object.fromEntries(Object.entries(timesInfo).map(([t, x]) => [t, confDaSigla(x.sigla)]).filter(([, c]) => c));
  const { elo, jog } = replay(jogos, linhas, coef, { conf: confTodos });
  // Garante a virada para a temporada corrente mesmo antes do primeiro jogo dela.
  if (elo.temporada !== temporada) {
    for (const t of Object.keys(elo.elo)) elo.elo[t] = elo.elo[t] * elo.p.manter + elo.p.media * (1 - elo.p.manter);
    elo.temporada = temporada;
  }

  const ativos = new Set(daTemporada.flatMap((j) => [j.casa, j.fora]));
  const conf = {};
  for (const t of ativos) {
    const c = confDaSigla(timesInfo[t]?.sigla);
    if (c) conf[t] = c;
  }
  const disputados = daTemporada.filter((j) => j.placar_casa !== null);
  const atualizado = disputados.at(-1)?.data ?? null;
  const hojeLesoes = (lesoesEm ?? '').slice(0, 10) || atualizado;

  // Data prevista de volta de cada lesionado ('fim' = resto da temporada), lida da nota.
  const voltas = {};
  for (const l of lesoes) if (l.atleta) voltas[l.atleta] = dataDeVolta(l, hojeLesoes);
  for (const l of lesoes) l.volta_prevista = voltas[l.atleta];
  const out = Object.keys(voltas).filter((a) => voltas[a] > hojeLesoes);
  const foraDaTemporada = out.filter((a) => voltas[a] === 'fim');
  const lesionados = Object.fromEntries(out.filter((a) => voltas[a] !== 'fim').map((a) => [a, voltas[a]]));

  // Quem volta entra com os minutos de quando jogava, mesmo que já tenha saído da média de
  // minutos de agora.
  const voltam = {};
  for (const l of lesoes) {
    if (voltas[l.atleta] === 'fim' || !conf[l.time]) continue;
    const m = jog.saudavel?.[l.atleta];
    if (m >= 5) (voltam[l.time] ??= {})[l.atleta] = m;
  }

  // Jogos da lista da tela (os 120 próximos), com o impacto de cada resultado.
  const listados = ate ? null : daTemporada.filter((j) => j.placar_casa === null).slice(0, 120).map((j) => j.id);
  const sim = simularTemporada(elo, jog, daTemporada, conf, { n, lesionados, voltam, tirados: foraDaTemporada, hoje: hojeLesoes, impacto: listados });

  const recorde = {};
  for (const j of disputados.filter((x) => x.tipo === 'REG' && !ehFinalDaCopa(x))) {
    for (const [t, m] of [[j.casa, j.placar_casa - j.placar_fora], [j.fora, j.placar_fora - j.placar_casa]]) {
      const r = (recorde[t] ??= { v: 0, d: 0 });
      if (m > 0) r.v++; else r.d++;
    }
  }
  const classificacao = montarClassificacao(disputados.filter((j) => j.tipo === 'REG' && !ehFinalDaCopa(j)), conf, timesInfo);

  const lesoesPorTime = {};
  for (const l of lesoes) (lesoesPorTime[l.time] ??= []).push(l);
  const outSet = new Set(out);

  const times = sim.times.map((t) => ({
    ...t, sigla: timesInfo[t.time].sigla, nome: timesInfo[t.time].nome, elo: eloDe(elo, t.time), ajuste: +(elo.res?.[t.time] ?? 0).toFixed(1),
    recorde: recorde[t.time] ?? { v: 0, d: 0 },
    rotacao: rotacao(jog, t.time, outSet, voltam[t.time]).slice(0, 12).map((r) => ({ ...r, min: +r.min.toFixed(1), nota: +r.nota.toFixed(2) })),
    lesoes: lesoesPorTime[t.time] ?? []
  }));

  const porId = Object.fromEntries(sim.proximos.map((p) => [p.id, p.prob_casa]));
  const travado = Object.fromEntries(sim.proximos.map((p) => [p.id, p.travado]));
  const forcaPorTime = Object.fromEntries(sim.times.map((t) => [t.time, t.forca]));
  const proximos = daTemporada.filter((j) => j.placar_casa === null).slice(0, 120).map((j) => {
    // quem deve chegar ao jogo com a posição travada perde o desconto na proporção dessa chance
    const [tc, tf] = travado[j.id] ?? [0, 0];
    const d = diferenca(elo, j, { casa: forcaPorTime[j.casa], fora: forcaPorTime[j.fora] }, { casa: tc * elo.p.travado, fora: tf * elo.p.travado });
    return { id: j.id, data: j.data, casa: j.casa, fora: j.fora, nota: j.nota, prob: probElo(d), linha: Math.round(d / elo.p.eloPorPonto * 2) / 2, prob_sim: porId[j.id] ?? null, travado: [tc, tf], impacto: sim.impacto?.[j.id] ?? null };
  });
  const resultados = disputados.slice(-40).map(({ id, data, casa, fora, placar_casa, placar_fora, nota: nt }) => ({ id, data, casa, fora, placar_casa, placar_fora, nota: nt }));

  // Ranking de jogadores: quem jogou 200+ minutos na temporada.
  const jogadores = Object.entries(jog.somas).filter(([, s]) => s.min >= 200)
    .map(([a, s]) => ({ atleta: a, nome: jog.nomes[a], time: jog.timeDe[a], sigla: timesInfo[jog.timeDe[a]]?.sigla, min: Math.round(s.min), nota: +nota(jog, a).toFixed(2) }))
    .sort((x, y) => y.nota - x.nota);

  // Estado mínimo para o "e se" no navegador: Elo, notas e minutos dos jogadores dos times de agora.
  const notas = {};
  for (const t of ativos) for (const a of [...Object.keys(jog.minutos[t] ?? {}), ...Object.keys(voltam[t] ?? {})]) notas[a] = nota(jog, a);
  const estadoJog = { coef: jog.coef, p: jog.p, temporada, notasFixas: notas, minutos: Object.fromEntries([...ativos].map((t) => [t, jog.minutos[t] ?? {}])), nomes: Object.fromEntries(Object.keys(notas).map((a) => [a, jog.nomes[a]])), pos: Object.fromEntries(Object.keys(notas).map((a) => [a, jog.pos?.[a] ?? ''])) };

  return {
    esporte: 'nba', temporada, atualizado, lesoes_em: lesoesEm, n: sim.n,
    times, classificacao, proximos, resultados, jogadores: jogadores.slice(0, 150),
    estado: { elo: { elo: elo.elo, res: elo.res ?? {}, temporada, p: elo.p }, jog: estadoJog, conf, lesionados, voltam, fora_temporada: foraDaTemporada, hoje: hojeLesoes },
    jogos_temporada: daTemporada.map(({ id, tipo, data, casa, fora, neutro, placar_casa, placar_fora, nota: nt }) => ({ id, tipo, data, casa, fora, neutro, placar_casa, placar_fora, nota: nt })),
    previsoes: proximos.filter((p) => p.data <= dataMais(atualizado ?? p.data, 3)).map((p) => ({ jogo: p.id, data_jogo: p.data, casa: p.casa, fora: p.fora, prob_casa: +p.prob.toFixed(4) })),
    evolucao: Object.fromEntries(times.map((t) => [t.sigla, { playoffs: +t.playoffs.toFixed(4), titulo: +t.titulo.toFixed(4) }]))
  };
}

// Classificação de hoje por conferência: V-D, aproveitamento, jogos atrás do líder, casa, fora,
// conferência, últimos 10 e sequência. Ordem por aproveitamento (o desempate oficial só vale no
// fim da temporada).
function montarClassificacao(disputados, conf, timesInfo) {
  const linhas = {};
  for (const t of Object.keys(conf)) linhas[t] = { time: t, sigla: timesInfo[t].sigla, nome: timesInfo[t].nome, v: 0, d: 0, casa: [0, 0], fora: [0, 0], conf: [0, 0], hist: [], pp: 0, pc: 0 };
  for (const j of disputados) {
    for (const [t, adv, mand] of [[j.casa, j.fora, true], [j.fora, j.casa, false]]) {
      const r = linhas[t];
      if (!r) continue;
      const [a, b] = mand ? [j.placar_casa, j.placar_fora] : [j.placar_fora, j.placar_casa];
      const k = a > b ? 0 : 1;
      if (k === 0) r.v++; else r.d++;
      (mand ? r.casa : r.fora)[k]++;
      if (conf[adv] === conf[t]) r.conf[k]++;
      r.hist.push(k === 0 ? 'V' : 'D');
      r.pp += a; r.pc += b;
    }
  }
  const saida = {};
  for (const c of ['Leste', 'Oeste']) {
    const l = Object.values(linhas).filter((r) => conf[r.time] === c).map((r) => {
      const ult = r.hist.slice(-10);
      let k = r.hist.length - 1;
      while (k > 0 && r.hist[k - 1] === r.hist.at(-1)) k--;
      const { hist, ...resto } = r;
      return { ...resto, pct: r.v + r.d ? r.v / (r.v + r.d) : 0, u10: [ult.filter((x) => x === 'V').length, ult.filter((x) => x === 'D').length], seq: r.hist.length ? `${r.hist.at(-1)}${r.hist.length - k}` : '' };
    }).sort((a, b) => b.pct - a.pct || (b.pp - b.pc) - (a.pp - a.pc));
    const lider = l[0];
    for (const r of l) r.atras = ((lider.v - r.v) + (r.d - lider.d)) / 2;
    saida[c] = l;
  }
  return saida;
}

function dataMais(d, dias) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + dias);
  return x.toISOString().slice(0, 10);
}
