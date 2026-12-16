// Monte Carlo da temporada europeia: o que falta de cada liga e as três copas da UEFA (fase
// de liga de 36 e mata-mata). A força anda dentro de cada simulação, com os alfas do replay.
import { mulberry32 } from '../rng.mjs';
import { copiar, jogar, novaLinha, somar, ordenar, idaEVolta, jogoUnico } from './torneio.mjs';
import { contextoDe } from './modelo.mjs';
import { vagasDaLiga } from './competicoes.mjs';
import { bonusDaFase, pontosDoJogo, BONUS_RODADA, pontosFifa, FIFA } from './pontuacao.mjs';

const sub = (forca, clubes) => ({
  atk: Object.fromEntries(clubes.map((c) => [c, forca.atk[c]])),
  def: Object.fromEntries(clubes.map((c) => [c, forca.def[c]]))
});

// Placar sorteado coerente com a escolha do "e se" ('casa', 'empate', 'fora').
function escolhido(f, c, fo, ctx, rnd, alfa, esc) {
  const ok = ([a, b]) => (esc === 'casa' ? a > b : esc === 'fora' ? a < b : a === b);
  for (let i = 0; i < 40; i++) {
    const g = copiar(sub(f, [c, fo]));
    const r = jogar(g, c, fo, ctx, rnd, null);
    if (ok(r)) { jogar(f, c, fo, ctx, rnd, alfa, r); return r; }
  }
  return esc === 'casa' ? [1, 0] : esc === 'fora' ? [0, 1] : [1, 1];
}

// Uma liga nacional. liga: de engine/futebol/competicoes.mjs (desempate, zonas, divisao).
// jogos: os da temporada corrente nessa liga, com e sem placar, em ordem de data.
export function simularLiga(forca, liga, jogos, p, gols, { n = 10000, semente = 2027, escolhas = {}, rastro = false, coletar = null } = {}) {
  const rnd = mulberry32(semente);
  const ctxDe = contextoDe(p, gols);
  const clubes = [...new Set(jogos.flatMap((j) => [j.casa, j.fora]))].sort();
  const N = clubes.length;
  const feitos = jogos.filter((j) => j.gc !== null);
  const faltam = jogos.filter((j) => j.gc === null && j.estado !== 'cancelado');
  const base = Object.fromEntries(clubes.map((c) => [c, novaLinha()]));
  const h2hBase = [];
  for (const j of feitos) somar(base, j.casa, j.fora, j.gc, j.gf, h2hBase);
  const res = Object.fromEntries(clubes.map((c) => [c, { pos: Array(N).fill(0), pontos: 0, gp: 0, gc: 0 }]));
  const probJogo = Object.fromEntries(faltam.map((j) => [j.id, [0, 0, 0]]));
  const split = liga.split;
  let r1 = null;

  for (let s = 0; s < n; s++) {
    const f = copiar(sub(forca, clubes));
    const tab = Object.fromEntries(clubes.map((c) => [c, { ...base[c] }]));
    const h2h = [...h2hBase];
    const sorteados = [];
    for (const j of faltam) {
      const ctx = ctxDe(j);
      const [gc, gf] = escolhas[j.id] ? escolhido(f, j.casa, j.fora, ctx, rnd, p.alfa, escolhas[j.id]) : jogar(f, j.casa, j.fora, ctx, rnd, p.alfa);
      somar(tab, j.casa, j.fora, gc, gf, h2h);
      probJogo[j.id][gc > gf ? 0 : gc === gf ? 1 : 2]++;
      if (rastro) sorteados.push({ id: j.id, data: j.data, casa: j.casa, fora: j.fora, gc, gf });
    }
    const chave = Object.fromEntries(clubes.map((c) => [c, rnd()]));
    let ordem = ordenar(clubes, tab, liga.desempate, h2h, chave);
    // Escócia: depois de 33 rodadas a liga se divide em duas de 6, que jogam mais 5 rodadas
    // (turno único dentro de cada metade). Os jogos da divisão só saem no fim da fase regular;
    // até lá são sorteados aqui, com mando alternado.
    if (split && tab[clubes[0]].J < split.total) {
      const metades = [ordem.slice(0, split.grupo), ordem.slice(split.grupo)];
      for (const m of metades) {
        for (let a = 0; a < m.length; a++) for (let b = a + 1; b < m.length; b++) {
          const [c, fo] = (a + b) % 2 ? [m[a], m[b]] : [m[b], m[a]];
          const [gc, gf] = jogar(f, c, fo, ctxDe({ comp: liga.id, neutro: false }), rnd, p.alfa);
          somar(tab, c, fo, gc, gf, h2h);
          if (rastro) sorteados.push({ id: `divisao-${c}-${fo}`, data: null, casa: c, fora: fo, gc, gf });
        }
      }
      ordem = [...ordenar(metades[0], tab, liga.desempate, h2h, chave), ...ordenar(metades[1], tab, liga.desempate, h2h, chave)];
    }
    if (coletar) coletar(s, ordem);
    ordem.forEach((c, i) => { const r = res[c]; r.pos[i]++; r.pontos += tab[c].P; r.gp += tab[c].GP; r.gc += tab[c].GC; });
    if (rastro && s === 0) r1 = { jogos: sorteados, classificacao: ordem.map((c) => ({ clube: c, ...tab[c] })), campeao: ordem[0] };
  }

  const z = liga.zonas, v = vagasDaLiga(z);
  const times = clubes.map((c) => {
    const r = res[c], pos = r.pos.map((x) => x / n);
    const soma = (a, b) => pos.slice(a, b).reduce((x, y) => x + y, 0);
    return {
      clube: c, atual: base[c], pontos: r.pontos / n, saldo: (r.gp - r.gc) / n, pos,
      titulo: pos[0], champions: soma(0, v.champions), europa: soma(v.champions, v.europa), conference: soma(v.europa, v.conference), rebaixa: z.rebaixa ? soma(N - z.rebaixa, N) : null
    };
  });
  const jogosProb = Object.fromEntries(Object.entries(probJogo).map(([id, v]) => [id, v.map((x) => x / n)]));
  return { n, times, jogos: jogosProb, ...(rastro ? { rastro: r1 } : {}) };
}

// Fase de liga de 36 (Champions, Europa League, Conference) e o mata-mata, como no
// regulamento desde 2024-25: 1º a 8º direto às oitavas; 9º a 24º no playoff (9/10 × 23/24,
// 11/12 × 21/22, 13/14 × 19/20, 15/16 × 17/18, o lado de cada par sorteado); 25º em diante
// fora. Oitavas: 1/2 contra o vencedor de 15/16 × 17/18, 3/4 contra 13/14 × 19/20, 5/6 contra
// 11/12 × 21/22, 7/8 contra 9/10 × 23/24. A chave depois segue a árvore: quem é 1º ou 2º só
// encontra o outro na final. Ida e volta com o mais bem classificado decidindo em casa; final
// em campo neutro.
export function simularUefa(forca, comp, jogos, p, gols, { n = 10000, semente = 2027, rastro = false, coletar = null } = {}) {
  const rnd = mulberry32(semente);
  const ctxDe = contextoDe(p, gols);
  const fase = jogos.filter((j) => j.fase === 'league-phase');
  const clubes = [...new Set(fase.flatMap((j) => [j.casa, j.fora]))].sort();
  if (clubes.length < 36) return null;
  const mm = jogos.filter((j) => j.fase !== 'league-phase' && j.gc !== null);
  const real = (a, b) => mm.find((j) => j.casa === a && j.fora === b);
  const feitos = fase.filter((j) => j.gc !== null), faltam = fase.filter((j) => j.gc === null && j.estado !== 'cancelado');
  const base = Object.fromEntries(clubes.map((c) => [c, novaLinha()]));
  const ptsBase = Object.fromEntries(clubes.map((c) => [c, 0]));
  const fifaBase = { ...ptsBase };
  for (const j of feitos) {
    somar(base, j.casa, j.fora, j.gc, j.gf);
    const [a, b] = pontosDoJogo(j.gc, j.gf); ptsBase[j.casa] += a; ptsBase[j.fora] += b;
    const [x, y] = pontosFifa(j.gc, j.gf); fifaBase[j.casa] += x; fifaBase[j.fora] += y;
  }
  const z = () => ({ pos: 0, top8: 0, playoff: 0, oitavas: 0, quartas: 0, semis: 0, final: 0, titulo: 0, pontos_uefa: 0 });
  const res = Object.fromEntries(clubes.map((c) => [c, z()]));
  const probJogo = Object.fromEntries(faltam.map((j) => [j.id, [0, 0, 0]]));
  const neutro = { comp: comp.id, neutro: true }, mando = (c) => ({ comp: comp.id, neutro: false, casa: c });
  const bonusRodada = BONUS_RODADA[comp.id];
  let r1 = null;

  for (let s = 0; s < n; s++) {
    const f = copiar(sub(forca, clubes));
    const tab = Object.fromEntries(clubes.map((c) => [c, { ...base[c] }]));
    const pts = { ...ptsBase }, fifa = { ...fifaBase };
    const sorteados = [];
    for (const j of faltam) {
      const [gc, gf] = jogar(f, j.casa, j.fora, ctxDe(j), rnd, p.alfa);
      somar(tab, j.casa, j.fora, gc, gf);
      const [a, b] = pontosDoJogo(gc, gf); pts[j.casa] += a; pts[j.fora] += b;
      const [x, y] = pontosFifa(gc, gf); fifa[j.casa] += x; fifa[j.fora] += y;
      probJogo[j.id][gc > gf ? 0 : gc === gf ? 1 : 2]++;
      if (rastro) sorteados.push({ id: j.id, casa: j.casa, fora: j.fora, gc, gf });
    }
    const chave = Object.fromEntries(clubes.map((c) => [c, rnd()]));
    const ord = ordenar(clubes, tab, 'saldo', [], chave);
    ord.forEach((c, i) => { res[c].pos += i + 1; if (i < 8) res[c].top8++; else if (i < 24) res[c].playoff++; pts[c] += bonusDaFase(comp.id, i + 1); fifa[c] += i < 8 ? FIFA.direto : i < 24 ? FIFA.fase : 0; });
    const fases = [];
    // Playoff: os pares de posições se enfrentam; dentro de cada par, o lado é sorteado.
    const par = (i) => (rnd() < 0.5 ? [ord[i], ord[i + 1]] : [ord[i + 1], ord[i]]);
    const confronto = (melhor, pior, nomeFase) => {
      const r = real(pior, melhor), v = real(melhor, pior);
      const x = idaEVolta(f, pior, melhor, mando(pior), rnd, p.alfa, {
        ida: r ? [r.gc, r.gf] : null, volta: v ? [v.gc, v.gf] : null,
        penaltis: v && v.pen_casa !== null ? (v.pen_casa > v.pen_fora ? melhor : pior) : null
      });
      for (const [gp, gm] of x.placares) {
        const [a, b] = pontosDoJogo(gp, gm); pts[pior] += a; pts[melhor] += b;
        const [u, w] = pontosFifa(gp, gm); fifa[pior] += u; fifa[melhor] += w;
      }
      if (rastro) fases.push({ fase: nomeFase, a: melhor, b: pior, placares: x.placares, vencedor: x.vencedor });
      return x.vencedor;
    };
    const po = [];
    for (const [a, b] of [[8, 22], [10, 20], [12, 18], [14, 16]]) {
      const A = par(a), B = par(b);
      po.push([confronto(A[0], B[0], 'playoff'), confronto(A[1], B[1], 'playoff')]);
    }
    const oit = [];
    for (const [k, pk] of [[0, 3], [2, 2], [4, 1], [6, 0]]) {
      const S = par(k), W = po[pk];
      oit.push([S[0], W[0]], [S[1], W[1]]);
    }
    const entra = (lista, campo) => { for (const [a, b] of lista) { res[a][campo]++; res[b][campo]++; pts[a] += bonusRodada; pts[b] += bonusRodada; fifa[a] += FIFA.fase; fifa[b] += FIFA.fase; } };
    entra(oit, 'oitavas');
    // No ranking da FIFA os 8 diretos já levaram os 12 da fase de liga; os 3 de chegar às oitavas
    // são só de quem veio do playoff.
    for (const [a] of oit) fifa[a] -= FIFA.fase;
    // Árvore: oit[0] (1/2) com oit[6] (7/8), oit[2] (3/4) com oit[4] (5/6), e o mesmo do outro lado.
    const v = oit.map(([a, b]) => confronto(a, b, 'oitavas'));
    const qf = [[v[0], v[6]], [v[2], v[4]], [v[1], v[7]], [v[3], v[5]]];
    entra(qf, 'quartas');
    const vq = qf.map(([a, b]) => confronto(a, b, 'quartas'));
    const sf = [[vq[0], vq[1]], [vq[2], vq[3]]];
    entra(sf, 'semis');
    const vs = sf.map(([a, b]) => confronto(a, b, 'semis'));
    entra([vs], 'final');
    const fin = jogoUnico(f, vs[0], vs[1], ctxDe(neutro), rnd, p.alfa);
    { const [a, b] = pontosDoJogo(fin.gc, fin.gf); pts[vs[0]] += a; pts[vs[1]] += b; }
    { const [a, b] = pontosFifa(fin.gc, fin.gf); fifa[vs[0]] += a; fifa[vs[1]] += b; }
    if (rastro) fases.push({ fase: 'final', a: vs[0], b: vs[1], placares: [[fin.gc, fin.gf]], penaltis: fin.penaltis, vencedor: fin.vencedor });
    res[fin.vencedor].titulo++;
    for (const c of clubes) res[c].pontos_uefa += pts[c];
    if (coletar) coletar(s, pts, fin.vencedor, fifa);
    if (rastro && s === 0) r1 = { jogos: sorteados, classificacao: ord.map((c) => ({ clube: c, ...tab[c] })), mata_mata: fases, campeao: fin.vencedor };
  }
  const times = clubes.map((c) => {
    const r = res[c];
    return { clube: c, atual: base[c], pos_media: r.pos / n, top8: r.top8 / n, playoff: r.playoff / n,
      oitavas: r.oitavas / n, quartas: r.quartas / n, semis: r.semis / n, final: r.final / n, titulo: r.titulo / n, pontos_uefa: r.pontos_uefa / n };
  });
  return { n, times, jogos: Object.fromEntries(Object.entries(probJogo).map(([id, v]) => [id, v.map((x) => x / n)])), ...(rastro ? { rastro: r1 } : {}) };
}
