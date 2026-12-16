// Projeção de AoE2: força das civs por tipo de mapa (ladder de alto nível), perfil de cada
// jogador (força, mapas, civs preferidas e afinidade), projeção da ladder 1v1 até o fim do ano
// e, quando a coleta da Liquipedia existe, o Elo de torneio e os torneios S-Tier.
import { readFileSync, existsSync } from 'node:fs';
import { lerCsv } from '../../engine/csv.mjs';
import { LN10_400, sigmoide, DIMENSOES } from '../../engine/aoe2/modelo.mjs';
import { forcaDasCivs, afinidades, preferencias } from '../../engine/aoe2/civs.mjs';
import { projetarLadder, forcaERitmo } from '../../engine/aoe2/ladder.mjs';
import { tabelaDeMapas, pesosDoMapa, normalizarMapa } from '../../engine/aoe2/dados.mjs';
import { tipoDoMapa } from '../../engine/aoe2/modelo.mjs';
import { montarTorneios } from '../../engine/aoe2/montar.mjs';
import { simularTemporadaS } from '../../engine/aoe2/temporada.mjs';

const arq = (f) => new URL(`../../data/aoe2/${f}`, import.meta.url);
const csv = (f) => (existsSync(arq(f)) ? lerCsv(readFileSync(arq(f), 'utf8')) : []);
const json = (f, d) => (existsSync(arq(f)) ? JSON.parse(readFileSync(arq(f), 'utf8')) : d);

export const TOPO_LADDER = 60;     // contas simuladas na projeção da ladder
export const MIN_JOGOS_PERFIL = 30;
// Passo semanal da força verdadeira: o desvio da mudança de 26 semanas da média de 12 semanas
// das contas acima de 2500 é ~60 pontos (34 contas, 2025-26); tirado o ruído da média, ~10/semana.
export const PASSO = 10; // partidas na ladder para entrar na lista de jogadores
const semanasAte = (de, ate) => Math.max(0, Math.round((new Date(ate) - new Date(de)) / (7 * 864e5)));

// Partidas da ladder já com tipo de mapa e diferença de rating.
export function partidasLadder(linhas, mapas) {
  const out = [];
  for (const p of linhas) {
    const pesos = pesosDoMapa(mapas, p.mapa);
    const ra = Number(p.ratingA), rb = Number(p.ratingB);
    if (!ra || !rb || !p.civA || !p.civB) continue;
    out.push({
      id: p.id, data: p.data, patch: Number(p.patch) || 0, mapa: normalizarMapa(p.mapa), pesos, tipo: tipoDoMapa(pesos),
      perfilA: p.perfilA, perfilB: p.perfilB, civA: p.civA, civB: p.civB, dif: ra - rb, ratingA: ra, ratingB: rb, y: Number(p.venceA)
    });
  }
  return out;
}

// Perfil de cada jogador pelas partidas da ladder: desvio por tipo de mapa (em pontos),
// afinidade com cada civ e preferências de civ por tipo. `quem` liga a conta ao jogador.
export function perfis(partidas, civs, quem) {
  const resMapa = {}, escolhas = [], paraAfinidade = [];
  for (const p of partidas) {
    const tab = civs[p.tipo] ?? {};
    const q = sigmoide(LN10_400 * p.dif + (tab[p.civA] ?? 0) - (tab[p.civB] ?? 0));
    for (const [perfil, civ, y, pr] of [[p.perfilA, p.civA, p.y, q], [p.perfilB, p.civB, 1 - p.y, 1 - q]]) {
      const j = quem(perfil);
      if (!j) continue;
      const r = ((resMapa[j] ??= {})[p.tipo] ??= { r: 0, w: 0, n: 0 });
      r.r += y - pr; r.w += pr * (1 - pr); r.n++;
      escolhas.push({ jogador: j, tipo: p.tipo, civ });
      paraAfinidade.push({ jogador: j, civ, p: pr, y });
    }
  }
  const mapas = {};
  for (const [j, tipos] of Object.entries(resMapa)) {
    mapas[j] = {};
    for (const d of DIMENSOES) {
      const r = tipos[d];
      // um passo de Newton com encolhimento de 40 jogos, em pontos de rating
      mapas[j][d] = r ? Math.round((r.r / (r.w + 10)) / LN10_400) : 0;
    }
  }
  return { mapas, afinidade: afinidades(paraAfinidade), prefs: preferencias(escolhas) };
}

// Datas da evolução retroativa: toda segunda-feira desde o começo do ano em curso.
export function datasDeCorte() {
  const hoje = new Date();
  const out = [];
  for (let d = new Date(Date.UTC(hoje.getUTCFullYear(), 0, 5)); d < hoje; d = new Date(d.getTime() + 7 * 864e5)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export function projetar({ n = 4000, ate = null } = {}) {
  const mapas = tabelaDeMapas(csv('mapas.csv'));
  const ranking = csv('ladder/ranking.csv');
  const contas = csv('ladder/contas.csv');
  const historicoLinhas = csv('ladder/historico.csv').filter((h) => !ate || h.semana < ate);
  const partidas = partidasLadder(csv('ladder/partidas.csv').filter((p) => !ate || p.data < ate), mapas);

  const atualizado = partidas.map((p) => p.data).sort().at(-1) ?? ate ?? '2026-12-16';
  const temporada = new Date(new Date(`${atualizado}T12:00:00Z`).getTime() + 30 * 864e5).getUTCFullYear();

  // ---- contas e jogadores ----
  const contaPorPerfil = new Map(contas.map((c) => [String(c.perfil), c]));
  const nomeRanking = new Map(ranking.map((r) => [String(r.perfil), r]));
  const jogadorDaConta = (perfil) => {
    const c = contaPorPerfil.get(String(perfil));
    if (c?.liquipedia) return c.liquipedia;
    return nomeRanking.has(String(perfil)) ? `#${perfil}` : null;
  };
  const historico = new Map();
  for (const h of historicoLinhas) {
    const l = historico.get(h.perfil) ?? [];
    l.push({ semana: h.semana, rating: Number(h.rating), jogos: Number(h.jogos) });
    historico.set(h.perfil, l);
  }
  for (const l of historico.values()) l.sort((a, b) => a.semana.localeCompare(b.semana));

  // ---- civs ----
  const civs = forcaDasCivs(partidas);
  const perfil = perfis(partidas, civs, jogadorDaConta);

  // ---- ladder: só a conta principal de cada jogador (a de maior rating hoje) ----
  const ratingHoje = (perfilId) => {
    if (!ate) { const r = nomeRanking.get(String(perfilId)); if (r) return Number(r.rating); }
    return historico.get(String(perfilId))?.at(-1)?.rating ?? null;
  };
  const candidatos = new Map();
  const todosPerfis = new Set([...ranking.map((r) => String(r.perfil)), ...historico.keys()]);
  for (const id of todosPerfis) {
    const rating = ratingHoje(id);
    if (!rating) continue;
    const jog = jogadorDaConta(id) ?? `#${id}`;
    const atual = candidatos.get(jog);
    if (!atual || rating > atual.rating) {
      const fr = forcaERitmo(historico.get(id) ?? [], atualizado);
      const c = contaPorPerfil.get(id);
      candidatos.set(jog, {
        id, jogador: jog, nome: c?.liquipedia || nomeRanking.get(id)?.nome || c?.nome || jog, conta: nomeRanking.get(id)?.nome ?? c?.nome ?? '',
        pais: nomeRanking.get(id)?.pais || c?.pais || '', rating, forca: fr?.forca ?? rating, ritmo: fr?.ritmo ?? 0
      });
    }
  }
  const contasLadder = [...candidatos.values()].sort((a, b) => b.rating - a.rating).slice(0, TOPO_LADDER);
  // matchmaking do topo: quanto o adversário fica abaixo, em média
  const gaps = partidas.filter((p) => p.ratingA > 2500 || p.ratingB > 2500).map((p) => Math.abs(p.ratingA - p.ratingB));
  const gap = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 60;
  const fimDoAno = `${temporada}-12-31`;
  const projLadder = contasLadder.length
    ? projetarLadder(contasLadder, { semanas: semanasAte(atualizado, fimDoAno), n, gap, passo: PASSO })
    : [];
  const porId = new Map(contasLadder.map((c) => [c.id, c]));
  const ladder = projLadder.map((r) => ({ ...porId.get(r.id), ...r, nome: porId.get(r.id).nome }));
  // Nas últimas semanas do ano, também a foto do ano que termina.
  const anoAtual = Number(atualizado.slice(0, 4));
  const fimAtual = anoAtual < temporada ? `${anoAtual}-12-31` : null;
  const ladderAtual = fimAtual && contasLadder.length
    ? projetarLadder(contasLadder, { semanas: Math.max(1, semanasAte(atualizado, fimAtual)), n, gap, passo: PASSO }).map((r) => ({ ...porId.get(r.id), ...r, nome: porId.get(r.id).nome }))
    : null;

  // ---- jogadores para o confronto e o Elo ----
  const jogosPorJogador = {};
  for (const p of partidas) for (const pf of [p.perfilA, p.perfilB]) { const j = jogadorDaConta(pf); if (j) jogosPorJogador[j] = (jogosPorJogador[j] ?? 0) + 1; }
  const enxugar = (o, min = 0.02) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v >= min).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
  const jogadores = [...candidatos.values()]
    .filter((c) => !c.jogador.startsWith('#') && (jogosPorJogador[c.jogador] ?? 0) >= MIN_JOGOS_PERFIL)
    .sort((a, b) => b.forca - a.forca)
    .map((c) => ({
      id: c.jogador, nome: c.nome, pais: c.pais, rating: c.rating, forca: Math.round(c.forca),
      mapas: perfil.mapas[c.jogador] ?? {}, jogos: jogosPorJogador[c.jogador] ?? 0,
      afinidade: Object.fromEntries(Object.entries(perfil.afinidade[c.jogador] ?? {}).filter(([, v]) => Math.abs(v) >= 0.03).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
      prefs: Object.fromEntries(Object.entries(perfil.prefs.jogadores[c.jogador] ?? {}).map(([t, o]) => [t, enxugar(o)]))
    }));

  // ---- torneios (Liquipedia), quando a coleta existe ----
  const paginas = ate ? null : json('liquipedia/paginas.json', null);
  const torneios = paginas ? montarTorneios(paginas, { jogadores, mapas, civs, n }) : { torneios: [], elo: [], aviso: 'aguardando a coleta da Liquipedia' };

  // ---- temporada S-Tier: torneios do calendário (data/aoe2/calendario.csv) sem chave ainda ----
  const comChave = new Set((torneios.torneios ?? []).map((t) => t.nome));
  const calendario = csv('calendario.csv').map((e) => ({ ...e, premio: Number(e.premio) || null, participantes: Number(e.participantes) || null }))
    .filter((e) => e.fim >= atualizado);
  const futuros = calendario.filter((e) => !comChave.has(e.nome));
  const temporadaS = futuros.length && jogadores.length
    ? simularTemporadaS(futuros, jogadores, { mapas, civs }, { n: Math.min(n, 2000) }).slice(0, 40)
    : [];

  const civsSaida = {};
  for (const [tipo, tab] of Object.entries(civs)) if (tipo !== 'patch') civsSaida[tipo] = Object.fromEntries(Object.entries(tab).map(([c, v]) => [c, Math.round(v * 1000) / 1000]));
  const jogosPorTipo = {};
  for (const p of partidas) jogosPorTipo[p.tipo] = (jogosPorTipo[p.tipo] ?? 0) + 1;

  const evolucao = {};
  // A evolução acompanha a corrida do ano em curso (em dezembro, a do ano que termina).
  for (const l of (ladderAtual ?? ladder).slice(0, 15)) evolucao[l.nome] = { ladder1: Math.round(l.primeiro * 1000) / 1000, top5: Math.round(l.top5 * 1000) / 1000 };

  return {
    esporte: 'aoe2', temporada, atualizado, n,
    ladder: { fim: fimDoAno, gap, semanas: semanasAte(atualizado, fimDoAno), contas: ladder, ranking: ranking.slice(0, 100),
      ...(ladderAtual ? { atual: { fim: fimAtual, semanas: Math.max(1, semanasAte(atualizado, fimAtual)), contas: ladderAtual.slice(0, 15) } } : {}) },
    civs: { patch: civs.patch, tabela: civsSaida, partidas: partidas.length, porTipo: jogosPorTipo, geral: perfil.prefs.geral },
    mapas,
    jogadores,
    ...torneios,
    calendario, temporadaS,
    backtest: json('backtest.json', null),
    previsoes: [],
    evolucao
  };
}
