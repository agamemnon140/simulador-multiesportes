// Monte Carlo de um torneio de AoE2: grupos (todos contra todos) e chaves de eliminação simples
// ou dupla, descritos como uma lista de séries ligadas umas às outras.
//
// torneio: {
//   id, nome, jogadores: { id: jogador },          jogador como em serie.mjs
//   grupos: [{ id, jogadores: [ids], avancam }],
//   series: [{ id, fase, ordem, a: fonte, b: fonte, grupo?, bestof, pool, regra, semRepetir,
//              jogos: [...], vencedor: 'a'|'b'|null, colocacaoPerdedor?: '5-8' }],
//   premios: { colocacao: valor }
// }
// fonte: { jogador: id } | { vencedor: idSerie } | { perdedor: idSerie } | { grupo, posicao }
//
// A série final é a que não alimenta nenhuma outra; o vencedor dela é o campeão.
import { mulberry32 } from '../rng.mjs';
import { simularSerie } from './serie.mjs';

export const SEMENTE = 20261216;

function ordenar(series) {
  const porId = new Map(series.map((s) => [s.id, s]));
  const feito = new Set(), out = [];
  const dep = (f) => (f?.vencedor ?? f?.perdedor ?? null);
  const visitar = (s, pilha = new Set()) => {
    if (feito.has(s.id)) return;
    if (pilha.has(s.id)) throw new Error(`ciclo na chave em ${s.id}`);
    pilha.add(s.id);
    for (const f of [s.a, s.b]) { const d = dep(f); if (d && porId.has(d)) visitar(porId.get(d), pilha); }
    // séries que dependem de grupo vêm depois de todas as séries daquele grupo
    for (const f of [s.a, s.b]) if (f?.grupo) for (const g of series) if (g.grupo === f.grupo) visitar(g, pilha);
    feito.add(s.id); out.push(s);
  };
  for (const s of series) visitar(s);
  return out;
}

function classificarGrupo(g, res, rnd) {
  const t = Object.fromEntries(g.jogadores.map((id) => [id, { id, v: 0, saldo: 0, sorte: rnd() }]));
  for (const r of res) {
    if (!t[r.a] || !t[r.b]) continue;
    const [pa, pb] = r.placar;
    t[r.vencedor].v++;
    t[r.a].saldo += pa - pb; t[r.b].saldo += pb - pa;
  }
  return Object.values(t).sort((x, y) => y.v - x.v || y.saldo - x.saldo || y.sorte - x.sorte).map((x) => x.id);
}

export function simularTorneio(tor, ctx, { n = 5000, escolhas = {}, semente = SEMENTE, rastro = false } = {}) {
  const rnd = mulberry32(semente);
  const series = ordenar(tor.series);
  const alimenta = new Set();
  for (const s of tor.series) for (const f of [s.a, s.b]) { if (f?.vencedor) alimenta.add(`v:${f.vencedor}`); if (f?.perdedor) alimenta.add(`p:${f.perdedor}`); }
  const finais = tor.series.filter((s) => !alimenta.has(`v:${s.id}`) && !s.grupo);
  const final = finais.length === 1 ? finais[0] : finais.sort((a, b) => (b.ordem ?? 0) - (a.ordem ?? 0))[0];

  const ids = Object.keys(tor.jogadores);
  const cont = Object.fromEntries(ids.map((id) => [id, { titulo: 0, final: 0, fases: {}, premio: 0, colocacoes: {} }]));
  let ultimoRastro = null;

  for (let it = 0; it < n; it++) {
    const vencedor = {}, perdedor = {}, resGrupo = {}, posGrupo = {};
    const rastroSeries = [];
    const quem = (f) => {
      if (!f) return null;
      if (f.jogador) return f.jogador;
      if (f.vencedor) return vencedor[f.vencedor] ?? null;
      if (f.perdedor) return perdedor[f.perdedor] ?? null;
      if (f.grupo) {
        if (!posGrupo[f.grupo]) {
          const g = tor.grupos.find((x) => x.id === f.grupo);
          posGrupo[f.grupo] = classificarGrupo(g, resGrupo[f.grupo] ?? [], rnd);
        }
        return posGrupo[f.grupo][f.posicao - 1] ?? null;
      }
      return null;
    };
    const fasesJogadas = {};
    const colocacao = {};
    for (const s of series) {
      const a = quem(s.a), b = quem(s.b);
      if (!a || !b) { if (a || b) vencedor[s.id] = a ?? b; continue; }
      for (const id of [a, b]) (fasesJogadas[id] ??= new Set()).add(s.fase);
      let r;
      const fixo = escolhas[s.id] ?? (s.vencedor ? (s.vencedor === 'a' ? a : b) : null);
      if (fixo) {
        r = { vencedor: fixo === a ? 'a' : 'b', placar: s.placar ?? [fixo === a ? 1 : 0, fixo === a ? 0 : 1], jogos: [] };
      } else {
        r = simularSerie(tor.jogadores[a], tor.jogadores[b], s, ctx, rnd, { rastro });
      }
      const v = r.vencedor === 'a' ? a : b, p = r.vencedor === 'a' ? b : a;
      vencedor[s.id] = v; perdedor[s.id] = p;
      if (s.grupo) (resGrupo[s.grupo] ??= []).push({ a, b, vencedor: v, placar: r.placar });
      if (s.colocacaoPerdedor && !alimenta.has(`p:${s.id}`)) colocacao[p] = s.colocacaoPerdedor;
      if (rastro) rastroSeries.push({ id: s.id, fase: s.fase, a, b, vencedor: v, placar: r.placar, jogos: r.jogos });
    }
    // eliminados nos grupos
    for (const g of tor.grupos ?? []) {
      const pos = posGrupo[g.id] ?? classificarGrupo(g, resGrupo[g.id] ?? [], rnd);
      posGrupo[g.id] = pos;
      for (let k = g.avancam; k < pos.length; k++) colocacao[pos[k]] ??= g.colocacao ?? 'grupos';
    }
    const campeao = final ? vencedor[final.id] : null;
    if (campeao) { colocacao[campeao] = '1'; cont[campeao].titulo++; }
    if (final && perdedor[final.id]) colocacao[perdedor[final.id]] = '2';
    for (const id of ids) {
      const c = cont[id];
      for (const f of fasesJogadas[id] ?? []) c.fases[f] = (c.fases[f] ?? 0) + 1;
      if (final && (vencedor[final.id] === id || perdedor[final.id] === id)) c.final++;
      const col = colocacao[id];
      if (col) { c.colocacoes[col] = (c.colocacoes[col] ?? 0) + 1; c.premio += tor.premios?.[col] ?? 0; }
    }
    if (rastro) ultimoRastro = { series: rastroSeries, campeao, grupos: posGrupo };
  }
  const jogadores = ids.map((id) => {
    const c = cont[id];
    return {
      id, nome: tor.jogadores[id].nome ?? id,
      titulo: c.titulo / n, final: c.final / n, premio: c.premio / n,
      fases: Object.fromEntries(Object.entries(c.fases).map(([k, v]) => [k, v / n])),
      colocacoes: Object.fromEntries(Object.entries(c.colocacoes).map(([k, v]) => [k, v / n]))
    };
  }).sort((a, b) => b.titulo - a.titulo || b.final - a.final);
  return { jogadores, rastro: ultimoRastro };
}
