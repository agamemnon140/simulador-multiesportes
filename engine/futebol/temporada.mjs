// Monte Carlo da temporada europeia: o que falta de cada liga e as três copas da UEFA (fase
// de liga de 36 e mata-mata). A força anda dentro de cada simulação, com os alfas do replay.
import { mulberry32 } from '../rng.mjs';
import { copiar, jogar, novaLinha, somar, ordenar, idaEVolta, jogoUnico } from './torneio.mjs';
import { contextoDe } from './modelo.mjs';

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
export function simularLiga(forca, liga, jogos, p, gols, { n = 10000, semente = 2027, escolhas = {} } = {}) {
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

  for (let s = 0; s < n; s++) {
    const f = copiar(sub(forca, clubes));
    const tab = Object.fromEntries(clubes.map((c) => [c, { ...base[c] }]));
    const h2h = [...h2hBase];
    for (const j of faltam) {
      const ctx = ctxDe(j);
      const [gc, gf] = escolhas[j.id] ? escolhido(f, j.casa, j.fora, ctx, rnd, p.alfa, escolhas[j.id]) : jogar(f, j.casa, j.fora, ctx, rnd, p.alfa);
      somar(tab, j.casa, j.fora, gc, gf, h2h);
      probJogo[j.id][gc > gf ? 0 : gc === gf ? 1 : 2]++;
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
        }
      }
      ordem = [...ordenar(metades[0], tab, liga.desempate, h2h, chave), ...ordenar(metades[1], tab, liga.desempate, h2h, chave)];
    }
    ordem.forEach((c, i) => { const r = res[c]; r.pos[i]++; r.pontos += tab[c].P; r.gp += tab[c].GP; r.gc += tab[c].GC; });
  }

  const z = liga.zonas;
  const times = clubes.map((c) => {
    const r = res[c], pos = r.pos.map((x) => x / n);
    const soma = (a, b) => pos.slice(a, b).reduce((x, y) => x + y, 0);
    return {
      clube: c, atual: base[c], pontos: r.pontos / n, saldo: (r.gp - r.gc) / n, pos,
      titulo: pos[0], topo: soma(0, z.topo), rebaixa: z.rebaixa ? soma(N - z.rebaixa, N) : null
    };
  });
  const jogosProb = Object.fromEntries(Object.entries(probJogo).map(([id, v]) => [id, v.map((x) => x / n)]));
  return { n, times, jogos: jogosProb };
}

// Fase de liga de 36 (Champions, Europa League, Conference) e o mata-mata, como no
// regulamento desde 2024-25: 1º a 8º direto às oitavas; 9º a 24º no playoff (9/10 × 23/24,
// 11/12 × 21/22, 13/14 × 19/20, 15/16 × 17/18, o lado de cada par sorteado); 25º em diante
// fora. Oitavas: 1/2 contra o vencedor de 15/16 × 17/18, 3/4 contra 13/14 × 19/20, 5/6 contra
// 11/12 × 21/22, 7/8 contra 9/10 × 23/24. A chave depois segue a árvore: quem é 1º ou 2º só
// encontra o outro na final. Ida e volta com o mais bem classificado decidindo em casa; final
// em campo neutro.
export function simularUefa(forca, comp, jogos, p, gols, { n = 10000, semente = 2027 } = {}) {
  const rnd = mulberry32(semente);
  const ctxDe = contextoDe(p, gols);
  const fase = jogos.filter((j) => j.fase === 'league-phase');
  const clubes = [...new Set(fase.flatMap((j) => [j.casa, j.fora]))].sort();
  if (clubes.length < 36) return null;
  const mm = jogos.filter((j) => j.fase !== 'league-phase' && j.gc !== null);
  const real = (a, b) => mm.find((j) => j.casa === a && j.fora === b);
  const feitos = fase.filter((j) => j.gc !== null), faltam = fase.filter((j) => j.gc === null && j.estado !== 'cancelado');
  const base = Object.fromEntries(clubes.map((c) => [c, novaLinha()]));
  for (const j of feitos) somar(base, j.casa, j.fora, j.gc, j.gf);
  const z = () => ({ pos: 0, top8: 0, playoff: 0, oitavas: 0, quartas: 0, semis: 0, final: 0, titulo: 0 });
  const res = Object.fromEntries(clubes.map((c) => [c, z()]));
  const probJogo = Object.fromEntries(faltam.map((j) => [j.id, [0, 0, 0]]));
  const neutro = { comp: comp.id, neutro: true }, mando = (c) => ({ comp: comp.id, neutro: false, casa: c });

  for (let s = 0; s < n; s++) {
    const f = copiar(sub(forca, clubes));
    const tab = Object.fromEntries(clubes.map((c) => [c, { ...base[c] }]));
    for (const j of faltam) {
      const [gc, gf] = jogar(f, j.casa, j.fora, ctxDe(j), rnd, p.alfa);
      somar(tab, j.casa, j.fora, gc, gf);
      probJogo[j.id][gc > gf ? 0 : gc === gf ? 1 : 2]++;
    }
    const chave = Object.fromEntries(clubes.map((c) => [c, rnd()]));
    const ord = ordenar(clubes, tab, 'saldo', [], chave);
    ord.forEach((c, i) => { res[c].pos += i + 1; if (i < 8) res[c].top8++; else if (i < 24) res[c].playoff++; });
    // Playoff: os pares de posições se enfrentam; dentro de cada par, o lado é sorteado.
    const par = (i) => (rnd() < 0.5 ? [ord[i], ord[i + 1]] : [ord[i + 1], ord[i]]);
    const confronto = (melhor, pior) => {
      const r = real(pior, melhor), v = real(melhor, pior);
      return idaEVolta(f, pior, melhor, mando(pior), rnd, p.alfa, {
        ida: r ? [r.gc, r.gf] : null, volta: v ? [v.gc, v.gf] : null,
        penaltis: v && v.pen_casa !== null ? (v.pen_casa > v.pen_fora ? melhor : pior) : null
      }).vencedor;
    };
    const po = [];
    for (const [a, b] of [[8, 22], [10, 20], [12, 18], [14, 16]]) {
      const A = par(a), B = par(b);
      po.push([confronto(A[0], B[0]), confronto(A[1], B[1])]);
    }
    // po[0]: vencedores de 9/10 × 23/24 ... po[3]: de 15/16 × 17/18
    const oit = [];
    for (const [k, pk] of [[0, 3], [2, 2], [4, 1], [6, 0]]) {
      const S = par(k), W = po[pk];
      oit.push([S[0], W[0]], [S[1], W[1]]);
    }
    for (const [a, b] of oit) { res[a].oitavas++; res[b].oitavas++; }
    // Árvore: oit[0] (1/2) com oit[6] (7/8), oit[2] (3/4) com oit[4] (5/6), e o mesmo do outro lado.
    const v = oit.map(([a, b]) => confronto(a, b));
    const qf = [[v[0], v[6]], [v[2], v[4]], [v[1], v[7]], [v[3], v[5]]];
    for (const [a, b] of qf) { res[a].quartas++; res[b].quartas++; }
    const vq = qf.map(([a, b]) => confronto(a, b));
    const sf = [[vq[0], vq[1]], [vq[2], vq[3]]];
    for (const [a, b] of sf) { res[a].semis++; res[b].semis++; }
    const vs = sf.map(([a, b]) => confronto(a, b));
    res[vs[0]].final++; res[vs[1]].final++;
    const fin = jogoUnico(f, vs[0], vs[1], ctxDe(neutro), rnd, p.alfa);
    res[fin.vencedor].titulo++;
  }
  const times = clubes.map((c) => {
    const r = res[c];
    return { clube: c, atual: base[c], pos_media: r.pos / n, top8: r.top8 / n, playoff: r.playoff / n,
      oitavas: r.oitavas / n, quartas: r.quartas / n, semis: r.semis / n, final: r.final / n, titulo: r.titulo / n };
  });
  return { n, times, jogos: Object.fromEntries(Object.entries(probJogo).map(([id, v]) => [id, v.map((x) => x / n)])) };
}
