// Projeção do xadrez: ajusta o modelo de empate de cada ritmo nas partidas de elite, simula os
// torneios de elite em andamento e projeta o ranking mundial de clássico, rápido e blitz até a
// lista do fim da temporada.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { RITMOS, INICIAL, ajustar, probs } from '../../engine/xadrez/modelo.mjs';
import { simularTorneio, completarTodos } from '../../engine/xadrez/torneio.mjs';
import { simularRanking, calibrarSigma, fatorAtividade, chanceParada } from '../../engine/xadrez/ranking.mjs';
import { simularCorrida, PARAMETROS } from '../../engine/xadrez/candidatos.mjs';
import { chaveNome } from '../../engine/xadrez/pgn.mjs';

// Corrida ao Candidates 2028. Campeão mundial desde 11/12/2026 (venceu Gukesh em Genebra), fica
// fora pelo regulamento. Carlsen não disputa o ciclo do título desde 2023 (não jogou os
// Candidatos de 2024 nem de 2026): joga o Total Chess, mas não fica com vaga.
export const CAMPEAO = 'Javokhir Sindarov';
export const NAO_DISPUTAM = ['Magnus Carlsen'];

const arq = (f) => new URL(`../../data/xadrez/${f}`, import.meta.url);
const csv = (f) => (existsSync(arq(f)) ? lerCsv(readFileSync(arq(f), 'utf8')) : []);
const json = (f, d) => (existsSync(arq(f)) ? JSON.parse(readFileSync(arq(f), 'utf8')) : d);

export const MEDIA_ELITE = 2500;   // partidas do ajuste: média dos dois ratings a partir daqui
export const MIN_AJUSTE = 1000;    // menos partidas que isso num ritmo: fica o ponto de partida
export const TOPO_RANKING = 100;   // jogadores simulados por ritmo

export function partidasElite(linhas) {
  return linhas.map((p) => ({ data: p.data, ritmo: p.ritmo, rb: +p.elo_brancas, rp: +p.elo_pretas, res: +p.resultado }))
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.data) && (p.rb + p.rp) / 2 >= MEDIA_ELITE);
}

export function ajustarModelos(partidas) {
  const modelos = {}, ajuste = {};
  for (const r of RITMOS) {
    const ps = partidas.filter((p) => p.ritmo === r);
    const empates = ps.filter((p) => p.res === 0.5).length;
    ajuste[r] = { partidas: ps.length, taxa_empate: ps.length ? empates / ps.length : null,
      brancas: ps.length ? ps.filter((p) => p.res === 1).length / ps.length : null };
    modelos[r] = ps.length >= MIN_AJUSTE ? ajustar(ps, INICIAL[r]) : { ...INICIAL[r] };
    ajuste[r].ajustado = ps.length >= MIN_AJUSTE;
  }
  return { modelos, ajuste };
}

// Chance de um jogador do topo (150 maiores ratings no ano) passar o ano seguinte sem nenhuma
// partida transmitida, por faixa de partidas no ano; média das janelas que o histórico permite.
export function taxaParada(agenda, r, ultimoMes) {
  const faixas = [5, 15, 30, Infinity].map((ate) => ({ ate, n: 0, z: 0 }));
  for (let k = 1; k <= 3; k++) {
    const fim = mesMenos(ultimoMes, 12 * k), ini = mesMenos(fim, 12), prox = mesMenos(ultimoMes, 12 * (k - 1));
    const soma = (de, ate) => {
      const g = new Map(), e = new Map();
      for (const a of agenda) if (a.ritmo === r && a.mes > de && a.mes <= ate) { g.set(a.id, (g.get(a.id) ?? 0) + a.jogos); e.set(a.id, Math.max(e.get(a.id) ?? 0, a.elo)); }
      return [g, e];
    };
    const [g1, e1] = soma(ini, fim), [g2] = soma(fim, prox);
    if (!g1.size) continue;
    for (const [id] of [...e1].sort((a, b) => b[1] - a[1]).slice(0, 150)) {
      const f = faixas.find((x) => g1.get(id) <= x.ate);
      f.n++; if (!g2.has(id)) f.z++;
    }
  }
  return faixas.map((f) => ({ ate: f.ate === Infinity ? null : f.ate, jogadores: f.n, taxa: f.n ? +(f.z / f.n).toFixed(3) : 0 }));
}

const mesMenos = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + (m - 1) - n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

// Com `ate` (AAAA-MM-DD), projeta como se fosse aquele dia: só partidas e meses anteriores, o
// rating de cada um é o último visto nas transmissões até ali e os torneios de agora ficam de fora.
export function projetar({ n = 10000, nRanking = 3000, ate = null } = {}) {
  const linhasPartidas = csv('partidas.csv').filter((p) => !ate || p.data < ate);
  const agenda = csv('agenda.csv').map((a) => ({ ...a, jogos: +a.jogos, elo: +a.elo })).filter((a) => !ate || a.mes < ate.slice(0, 7));
  let jogadoresCsv = csv('jogadores.csv');
  const torneiosBrutos = ate ? [] : json('torneios.json', []);
  if (ate) {
    const ult = {};
    for (const a of agenda) (ult[a.id] ??= {})[a.ritmo] = a.elo;
    jogadoresCsv = jogadoresCsv.map((j) => ({ ...j, classico: ult[j.id]?.classico ?? '', rapido: ult[j.id]?.rapido ?? '', blitz: ult[j.id]?.blitz ?? '' }));
  }
  const partidas = partidasElite(linhasPartidas);
  const { modelos, ajuste } = ajustarModelos(partidas);

  const datas = [
    ...linhasPartidas.map((p) => p.data),
    ...torneiosBrutos.map((t) => (t.ultima_rodada ? new Date(t.ultima_rodada).toISOString().slice(0, 10) : ''))
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const atualizado = datas.at(-1) ?? null;
  const hoje = atualizado ? new Date(`${atualizado}T12:00:00Z`) : new Date(Date.UTC(2026, 11, 16));
  // nas últimas semanas do ano, a temporada projetada já é a seguinte
  const temporada = new Date(hoje.getTime() + 45 * 864e5).getUTCFullYear();
  const fracao = Math.max(0, (Date.UTC(temporada, 11, 31) - hoje.getTime()) / (365 * 864e5));

  // ---- torneios ----
  const torneios = torneiosBrutos.map((t) => {
    const sim = simularTorneio(t, modelos, { n: t.formato === 'suico' ? Math.min(n, 2000) : n });
    const porId = new Map(sim.jogadores.map((j) => [j.id, j]));
    const pontos = new Map(t.jogadores.map((j) => [j.id, 0]));
    const jogados = new Map(t.jogadores.map((j) => [j.id, 0]));
    for (const g of t.jogos) {
      if (g.res == null) continue;
      pontos.set(g.b, pontos.get(g.b) + g.res); pontos.set(g.p, pontos.get(g.p) + 1 - g.res);
      jogados.set(g.b, jogados.get(g.b) + 1); jogados.set(g.p, jogados.get(g.p) + 1);
    }
    const proxRodada = Math.min(...t.jogos.filter((g) => g.res == null && g.rodada != null).map((g) => g.rodada));
    const jogadores = t.jogadores.map((j) => ({ ...j, pontos: pontos.get(j.id), jogos: jogados.get(j.id), ...porId.get(j.id) }))
      .sort((a, b) => b.titulo - a.titulo || b.pontos_esp - a.pontos_esp);
    const pr = new Map(sim.proximos.map((p) => [p.id, p]));
    return {
      ...t, n: sim.n, jogadores,
      jogos: t.jogos.map((g) => ({ ...g, ...(pr.has(g.id) ? { v: pr.get(g.id).v, e: pr.get(g.id).e, d: pr.get(g.id).d } : {}) })),
      faltam: (t.formato === 'suico' ? Math.max(0, t.rodadas - Math.max(0, ...t.jogos.filter((g) => g.res != null).map((g) => g.rodada ?? 0)))
        : completarTodos(t).filter((g) => g.res == null).length),
      proxima_rodada: Number.isFinite(proxRodada) ? proxRodada : null
    };
  });

  // ---- ranking ----
  const ultimoMes = agenda.map((a) => a.mes).sort().at(-1);
  const rankings = {}, sigmas = {}, conhecidasPor = {}, paradas = {}, jogosPor = {}, referencia = {};
  for (const r of RITMOS) {
    if (!ultimoMes) { rankings[r] = []; continue; }
    const inicio = mesMenos(ultimoMes, 11);
    const doAno = agenda.filter((a) => a.ritmo === r && a.mes >= inicio);
    const jogosAno = new Map();
    for (const a of doAno) jogosAno.set(a.id, (jogosAno.get(a.id) ?? 0) + a.jogos);
    // ativos: rating FIDE no ritmo e partida transmitida no último ano
    const pool = jogadoresCsv.filter((j) => +j[r] && jogosAno.has(j.id))
      .map((j) => ({ id: j.id, nome: j.nome, federacao: j.federacao, titulo: j.titulo, nascimento: +j.nascimento || null, rating: +j[r], jogosAno: jogosAno.get(j.id) }))
      .sort((a, b) => b.rating - a.rating).slice(0, TOPO_RANKING);

    // sigma: variação de 12 meses de quem estava no topo um ano antes
    const ini = mesMenos(ultimoMes, 12);
    const pares = [];
    // elo no começo: último mês com jogo até `ini`; no fim: último mês com jogo até ultimoMes
    const ultimoAte = (limite, desde) => {
      const m = new Map();
      for (const a of agenda) if (a.ritmo === r && a.mes <= limite && a.mes >= desde) m.set(a.id, a.elo);
      return m;
    };
    const eIni = ultimoAte(ini, mesMenos(ini, 11)), eFim = ultimoAte(ultimoMes, mesMenos(ultimoMes, 2));
    const topoIni = [...eIni.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOPO_RANKING);
    for (const [id, elo] of topoIni) {
      if (!eFim.has(id)) continue;
      const jogos = agenda.filter((a) => a.ritmo === r && a.id === id && a.mes > ini).reduce((s, a) => s + a.jogos, 0);
      if (jogos >= 5) pares.push({ rating: elo, jogos, variacao: eFim.get(id) - elo });
    }
    const cal = calibrarSigma(pares, { modelo: modelos[r], ritmo: r });
    sigmas[r] = cal ? { ...cal, sigma: Math.round(cal.sigma * 10) / 10 } : { sigma: 25, jogadores: pares.length, padrao: true };

    const conhecidas = torneios.filter((t) => t.ritmo === r).flatMap((t) => {
      const rt = new Map(t.jogadores.map((j) => [j.id, j.rating]));
      return completarTodos(t).filter((g) => g.res == null).map((g) => ({ b: g.b, p: g.p, rb: rt.get(g.b), rp: rt.get(g.p), res: null }));
    });
    conhecidasPor[r] = conhecidas;
    // quem joga pouco: incerteza maior e chance de parar, medida no histórico
    paradas[r] = taxaParada(agenda, r, ultimoMes);
    jogosPor[r] = jogosAno;
    const ord = pool.map((j) => j.jogosAno).sort((a, b) => a - b);
    referencia[r] = ord[Math.floor(ord.length / 2)] ?? 20;
    for (const j of pool) {
      j.sigma = +(sigmas[r].sigma * fatorAtividade(j.jogosAno, referencia[r])).toFixed(1);
      j.parada = chanceParada(paradas[r], j.jogosAno);
    }
    const sim = pool.length ? simularRanking(pool, { modelo: modelos[r], ritmo: r, sigma: sigmas[r].sigma, fracao, conhecidas, n: nRanking }) : [];
    const porId = new Map(sim.map((x) => [x.id, x]));
    rankings[r] = pool.map((j, i) => ({ ...j, posicao: i + 1, ...porId.get(j.id) }));
  }

  // ---- corrida ao Candidates 2028 ----
  const circuito = ate ? [] : csv('circuito.csv');
  let candidatos = null;
  if (jogadoresCsv.length) {
    const porChave = new Map(jogadoresCsv.map((j) => [chaveNome(j.nome), j]));
    const dataCirc = circuito[0]?.data ?? null;
    const mesesFeitos = dataCirc ? (Date.parse(dataCirc) - Date.UTC(2026, 0, 1)) / (30.44 * 864e5) : 12;
    const mesesFaltam = dataCirc ? (Date.UTC(2027, 11, 31) - Date.parse(dataCirc)) / (30.44 * 864e5) : 12;
    const atividade = (id) => {
      const jc = jogosPor.classico?.get(id) ?? 0;
      const jt = RITMOS.reduce((s, r) => s + (jogosPor[r]?.get(id) ?? 0), 0);
      return {
        jogosClassico: jc, jogosTotal: jt, parada: paradas.classico ? chanceParada(paradas.classico, jc) : 0,
        sigma: Object.fromEntries(RITMOS.map((r) => [r, (sigmas[r]?.sigma ?? 25) * fatorAtividade(jogosPor[r]?.get(id) ?? 0, referencia[r] ?? 20)]))
      };
    };
    const lista = new Map(jogadoresCsv.map((j) => [j.id, { id: j.id, nome: j.nome, federacao: j.federacao, classico: +j.classico || 0, rapido: +j.rapido || 0, blitz: +j.blitz || 0, circuito: 0, ritmoCircuito: 0, posicao_circuito: null, ...atividade(j.id) }]));
    for (const c of circuito) {
      // nome igual; senão, o único jogador cujo nome contém todas as palavras deste
      // ("Hans Niemann" → "Niemann, Hans Moke")
      const k = chaveNome(c.nome).split(' ');
      const contem = jogadoresCsv.filter((x) => { const t = chaveNome(x.nome).split(' '); return k.every((p) => t.includes(p)); });
      const j = porChave.get(chaveNome(c.nome)) ?? (contem.length === 1 ? contem[0] : undefined);
      const id = j?.id ?? `circ:${chaveNome(c.nome)}`;
      if (!lista.has(id)) lista.set(id, { id, nome: c.nome, federacao: c.federacao, classico: 0, rapido: 0, blitz: 0 });
      // ganho até o fim de 2027: o jogador mantém o ritmo de eventos e a média de pontos por evento,
      // mas só os 12 melhores resultados contam
      const media = +c.pontos / Math.max(1, +c.eventos);
      const eventosFim = +c.eventos * (mesesFeitos + mesesFaltam) / mesesFeitos;
      const ganho = Math.max(0, media * Math.min(12, eventosFim) - +c.pontos);
      Object.assign(lista.get(id), { circuito: +c.pontos, ritmoCircuito: ganho, posicao_circuito: +c.posicao,
        eventosCircuito: +c.eventos, eventosFaltam: +c.eventos * mesesFaltam / mesesFeitos });
    }
    const js = [...lista.values()];
    const idDe = (n) => js.find((j) => chaveNome(j.nome) === chaveNome(n))?.id ?? null;
    const ctx = { campeao: idDe(CAMPEAO), ausentes: NAO_DISPUTAM.map(idDe).filter(Boolean), modelos,
      sigma: Object.fromEntries(RITMOS.map((r) => [r, sigmas[r]?.sigma ?? 25])) };
    const nCorrida = Math.min(n, 2000);
    const r = simularCorrida(js, ctx, { n: nCorrida });
    const porId = new Map(js.map((j) => [j.id, j]));
    candidatos = {
      n: nCorrida, circuito_em: dataCirc, campeao: CAMPEAO, nao_disputam: NAO_DISPUTAM, parametros: PARAMETROS,
      jogadores: r.filter((x) => x.total >= 0.001 || (porId.get(x.id).posicao_circuito ?? 999) <= 10)
        .map((x) => {
          const { ritmoCircuito, circuito: pontos_circuito, sigma, eventosFaltam, ...j } = porId.get(x.id);
          return { ...j, pontos_circuito, ...x };
        })
        .sort((a, b) => b.total - a.total || b.vence - a.vence)
    };
  }

  const previsoes = torneios.flatMap((t) => t.jogos.filter((g) => g.v != null && g.rodada === t.proxima_rodada)
    .map((g) => ({ jogo: g.id, torneio: t.id, ritmo: t.ritmo, brancas: g.b, pretas: g.p, v: +g.v.toFixed(4), e: +g.e.toFixed(4), d: +g.d.toFixed(4) })));

  const evolucao = {};
  for (const r of RITMOS) for (const j of rankings[r].slice(0, 30)) evolucao[`${r}:${j.id}`] = { primeiro: +j.primeiro.toFixed(4), topo: +j.topo.toFixed(4) };
  for (const t of torneios) for (const j of t.jogadores) evolucao[`${t.id}:${j.id}`] = { titulo: +j.titulo.toFixed(4) };
  for (const j of candidatos?.jogadores.slice(0, 30) ?? []) evolucao[`cand:${j.id}`] = { total: +j.total.toFixed(4), vence: +j.vence.toFixed(4) };

  // exemplos da curva de empate para a tela: mesma força, em três níveis
  const curva = Object.fromEntries(RITMOS.map((r) => [r, [2400, 2550, 2700, 2800].map((nivel) => ({ nivel, ...probs(modelos[r], nivel, nivel) }))]));

  return {
    esporte: 'xadrez', temporada, atualizado, n, n_ranking: nRanking, fracao: +fracao.toFixed(3),
    sem_dados: !linhasPartidas.length && !torneiosBrutos.length,
    modelos, ajuste, sigmas, paradas, referencia, curva, torneios, rankings, previsoes, conhecidas: conhecidasPor, candidatos,
    // seção Classificação: o ranking de hoje em cada ritmo
    classificacao: Object.fromEntries(RITMOS.map((r) => [r, rankings[r].map(({ id, nome, federacao, titulo, nascimento, rating, jogosAno, posicao }) => ({ id, nome, federacao, titulo, nascimento, rating, jogosAno, posicao }))])),
    evolucao: Object.keys(evolucao).length ? evolucao : undefined
  };
}
