// Monte Carlo da Copa do Mundo Feminina: repescagem intercontinental, fase de grupos (8 de 4,
// passam 2) e mata-mata em jogo único com prorrogação e pênaltis. A força anda dentro de cada
// simulação, com os alfas do replay. Jogo já disputado entra com o placar real.
import { mulberry32 } from '../rng.mjs';
import { copiar, jogar, jogoUnico, novaLinha, somar, ordenar } from '../futebol/torneio.mjs';
import { previsao } from '../futebol/forca.mjs';
import { criarImpacto } from '../impacto.mjs';

// Ordem dos jogos de cada grupo pela posição do sorteio (1 a 4), rodada a rodada.
export const RODADAS = [[[0, 1], [2, 3]], [[0, 2], [3, 1]], [[3, 0], [1, 2]]];

export const contextoCopa = (p, sede) => (casa, fora) => {
  const pc = casa === sede ? p.pesoCasa : fora === sede ? 1 - p.pesoCasa : 0.5;
  return { mc: p.total * pc, mf: p.total * (1 - pc), par: p.par };
};

// Jogos da fase de grupos, com o mandante do sorteio (só importa para a sede).
export function jogosDosGrupos(torneio, vagas = {}) {
  const out = [];
  RODADAS.forEach((rod, r) => {
    for (const [g, times] of Object.entries(torneio.grupos)) {
      for (const [i, k] of rod) {
        const casa = vagas[times[i]] ?? times[i], fora = vagas[times[k]] ?? times[k];
        out.push({ id: `${g}${r + 1}${i + 1}${k + 1}`, grupo: g, rodada: r + 1, casa, fora, pos: [i, k] });
      }
    }
  });
  return out;
}

// Placar real de um jogo da Copa (ou da repescagem), procurado nos jogos ingeridos, em
// qualquer ordem de mando. Devolve { gc, gf, penaltis } do ponto de vista de `casa`.
export function indiceReais(jogos, desde) {
  const m = new Map();
  for (const j of jogos) {
    if (j.data < desde || !/FIFA World Cup/.test(j.torneio)) continue;
    m.set(`${j.casa}|${j.fora}`, { gc: j.gc, gf: j.gf, penaltis: j.penaltis || null, data: j.data });
    m.set(`${j.fora}|${j.casa}`, { gc: j.gf, gf: j.gc, penaltis: j.penaltis || null, data: j.data });
  }
  return m;
}

// Sorteia um placar coerente com a escolha do "e se" ('casa', 'empate', 'fora').
function placarEscolhido(f, casa, fora, ctx, rnd, alfa, escolha) {
  const ok = ([a, b]) => (escolha === 'casa' ? a > b : escolha === 'fora' ? a < b : a === b);
  for (let i = 0; i < 40; i++) {
    const g = copiar({ atk: { [casa]: f.atk[casa], [fora]: f.atk[fora] }, def: { [casa]: f.def[casa], [fora]: f.def[fora] } });
    const r = jogar(g, casa, fora, ctx, rnd, null);
    if (ok(r)) return r;
  }
  return escolha === 'casa' ? [1, 0] : escolha === 'fora' ? [0, 1] : [1, 1];
}

// forca: a de hoje; reais: indiceReais; escolhas: { idDoJogo: 'casa'|'empate'|'fora' } para
// jogos de grupo e { R1: time } para a repescagem. impacto: true mede, em cada jogo de grupo
// ainda sem placar, a chance de passar às oitavas e de ganhar o grupo por resultado
// [casa, empate, fora] (engine/impacto.mjs), pela chave do jogo (grupo + posições do sorteio).
export function simularCopa(forca, torneio, p, { n = 20000, semente = 2027, reais = new Map(), escolhas = {}, rastro = false, impacto: querImpacto = false } = {}) {
  const rnd = mulberry32(semente);
  const ctxDe = contextoCopa(p, torneio.sede);
  const alfa = p.alfa;
  const todos = new Set();
  for (const g of Object.values(torneio.grupos)) for (const t of g) if (!/^R\d$/.test(t)) todos.add(t);
  for (const r of torneio.repescagem) { todos.add(r.a); todos.add(r.b); }
  const z = () => ({ vaga: 0, pos: [0, 0, 0, 0], pontos: 0, oitavas: 0, quartas: 0, semis: 0, final: 0, titulo: 0 });
  const res = Object.fromEntries([...todos].map((t) => [t, z()]));
  const probJogo = {};
  const finais = new Map();
  let r1 = null;
  const chaveJogo = (j) => `${j.grupo}${j.pos[0]}${j.pos[1]}`;
  const imp = querImpacto ? criarImpacto(jogosDosGrupos(torneio).map(chaveJogo), [...todos], ['oitavas', 'primeiro'], 3) : null;

  for (let s = 0; s < n; s++) {
    const f = copiar(forca);
    // Repescagem: campo neutro, jogo único.
    const vagas = {};
    const trilha = rastro && s === 0 ? { repescagem: [], grupos: [], classificacao: {}, mata_mata: [] } : null;
    for (const r of torneio.repescagem) {
      const real = reais.get(`${r.a}|${r.b}`);
      const esc = escolhas[r.id];
      const v = esc ? { vencedor: esc } : jogoUnico(f, r.a, r.b, ctxDe(r.a, r.b), rnd, alfa, real ?? null);
      vagas[r.id] = v.vencedor;
      if (trilha) trilha.repescagem.push({ id: r.id, a: r.a, b: r.b, vencedor: v.vencedor, placar: v.gc !== undefined ? [v.gc, v.gf] : null, penaltis: !!v.penaltis, real: !!real });
      res[v.vencedor].vaga++;
    }
    for (const t of todos) if (!torneio.repescagem.some((r) => r.a === t || r.b === t)) res[t].vaga++;

    // Grupos.
    const tab = {}, h2h = {}, ordem = {};
    for (const [g, times] of Object.entries(torneio.grupos)) {
      h2h[g] = [];
      for (const t of times) tab[vagas[t] ?? t] = novaLinha();
    }
    for (const j of jogosDosGrupos(torneio, vagas)) {
      const real = reais.get(`${j.casa}|${j.fora}`);
      const ctx = ctxDe(j.casa, j.fora);
      let gc, gf;
      if (real) [gc, gf] = jogar(f, j.casa, j.fora, ctx, rnd, alfa, [real.gc, real.gf]);
      else if (escolhas[j.id]) [gc, gf] = placarEscolhido(f, j.casa, j.fora, ctx, rnd, alfa, escolhas[j.id]);
      else [gc, gf] = jogar(f, j.casa, j.fora, ctx, rnd, alfa);
      somar(tab, j.casa, j.fora, gc, gf, h2h[j.grupo]);
      if (trilha) trilha.grupos.push({ id: j.id, grupo: j.grupo, rodada: j.rodada, casa: j.casa, fora: j.fora, gc, gf, real: !!real });
      const k = chaveJogo(j);
      if (imp && !real) imp.resultado(k, gc > gf ? 0 : gc === gf ? 1 : 2);
      const pj = (probJogo[k] ??= { casa: 0, empate: 0, fora: 0 });
      pj[gc > gf ? 'casa' : gc < gf ? 'fora' : 'empate']++;
    }
    for (const [g, times] of Object.entries(torneio.grupos)) {
      const ts = times.map((t) => vagas[t] ?? t);
      const chave = Object.fromEntries(ts.map((t) => [t, rnd()]));
      ordem[g] = ordenar(ts, tab, 'fifa', h2h[g], chave);
      ordem[g].forEach((t, i) => { res[t].pos[i]++; res[t].pontos += tab[t].P; });
      if (imp) { imp.valor(ordem[g][0], 'primeiro'); imp.valor(ordem[g][0], 'oitavas'); imp.valor(ordem[g][1], 'oitavas'); }
      if (trilha) trilha.classificacao[g] = ordem[g].map((t) => ({ time: t, ...tab[t] }));
    }

    // Mata-mata.
    const venc = {};
    const vaga = (c) => ordem[c[1]][+c[0] - 1];
    const jogoMM = (jogo, a, b) => {
      const real = reais.get(`${a}|${b}`);
      const r = jogoUnico(f, a, b, ctxDe(a, b), rnd, alfa, real && real.data >= torneio.inicio ? real : null);
      venc[jogo] = r.vencedor;
      if (trilha) trilha.mata_mata.push({ jogo, a, b, gc: r.gc, gf: r.gf, penaltis: !!r.penaltis, vencedor: r.vencedor });
      return r;
    };
    for (const o of torneio.oitavas) { const a = vaga(o.a), b = vaga(o.b); res[a].oitavas++; res[b].oitavas++; jogoMM(o.jogo, a, b); }
    for (const q of torneio.quartas) { const a = venc[q.a], b = venc[q.b]; res[a].quartas++; res[b].quartas++; jogoMM(q.jogo, a, b); }
    for (const sf of torneio.semis) { const a = venc[sf.a], b = venc[sf.b]; res[a].semis++; res[b].semis++; jogoMM(sf.jogo, a, b); }
    const a = venc[torneio.final.a], b = venc[torneio.final.b];
    res[a].final++; res[b].final++;
    const fin = jogoMM(torneio.final.jogo, a, b);
    res[fin.vencedor].titulo++;
    const kf = [a, b].sort().join('|');
    finais.set(kf, (finais.get(kf) ?? 0) + 1);
    if (trilha) r1 = { ...trilha, campeao: fin.vencedor };
    if (imp) imp.fechar();
  }

  const times = [...todos].map((t) => {
    const r = res[t];
    const naCopa = r.vaga || 1;
    return {
      time: t, vaga: r.vaga / n, pos: r.pos.map((x) => x / n), pontos: r.pontos / naCopa,
      oitavas: r.oitavas / n, quartas: r.quartas / n, semis: r.semis / n, final: r.final / n, titulo: r.titulo / n
    };
  });
  const jogos = Object.fromEntries(Object.entries(probJogo).map(([k, v]) => {
    const s = v.casa + v.empate + v.fora;
    return [k, { casa: v.casa / s, empate: v.empate / s, fora: v.fora / s }];
  }));
  const finaisProvaveis = [...finais.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, c]) => ({ times: k.split('|'), p: c / n }));
  const impacto = imp ? imp.resumir({
    participantes: Object.fromEntries(jogosDosGrupos(torneio).map((j) => [chaveJogo(j), [j.casa, j.fora]])), extras: 2
  }) : null;
  return { n, times, jogos, finais: finaisProvaveis, impacto, ...(rastro ? { rastro: r1 } : {}) };
}

// Chance de um jogo com a força de hoje (antes do torneio), para a lista de jogos.
export function chanceDoJogo(forca, p, sede, casa, fora) {
  const r = previsao(forca, casa, fora, contextoCopa(p, sede)(casa, fora));
  return { casa: r.pH, empate: r.pD, fora: r.pA, gols_casa: r.lC, gols_fora: r.lF };
}
