// Projeção do ranking mundial da FIDE num ritmo, até a lista do fim da temporada.
//
// Cada jogador tem uma força verdadeira desconhecida: o rating atual mais um desvio sorteado
// (sigma, medido no histórico de listas mensais). Ele joga o número de partidas que jogou nos
// últimos 12 meses (agenda do ano anterior, como no tênis), proporcional ao que falta da
// temporada; as partidas já emparelhadas nos torneios acompanhados (os inscritos) entram no
// lugar de parte dessa agenda, contra o adversário real. Cada partida move o rating pela
// regra da FIDE (K fixo, diferença limitada a 400), e o ranking sai do rating final.
import { mulberry32, normal } from '../rng.mjs';
import { probs, sortear } from './modelo.mjs';

export const K_FIDE = { classico: 10, rapido: 20, blitz: 20 };
// Adversário genérico: rating do jogador mais um desvio sorteado com este desvio-padrão.
export const DP_ADVERSARIO = 100;

export function esperadoFide(r, o) {
  const d = Math.max(-400, Math.min(400, r - o));
  return 1 / (1 + 10 ** (-d / 400));
}

function poisson(lambda, rnd) {
  if (lambda <= 0) return 0;
  if (lambda > 60) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(rnd)));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}

// jogadores: [{ id, rating, jogosAno }]; conhecidas: [{ b, p, res }] com ids (res null = a jogar)
// Com `rastro: true` (e n = 1), devolve também os ratings finais e as partidas de cada jogador
// da simulação sorteada, para a seção "Uma temporada".
export function simularRanking(jogadores, { modelo, ritmo, sigma, fracao, conhecidas = [], n = 4000, semente = 20261216, topo = 10, rastro = false }) {
  const rnd = mulberry32(semente);
  const m = jogadores.length;
  const idx = new Map(jogadores.map((j, i) => [j.id, i]));
  const k = K_FIDE[ritmo];
  const r0 = jogadores.map((j) => j.rating);
  const minhas = new Float64Array(m);
  const conh = conhecidas.filter((g) => idx.has(g.b) || idx.has(g.p));
  for (const g of conh) { if (idx.has(g.b)) minhas[idx.get(g.b)]++; if (idx.has(g.p)) minhas[idx.get(g.p)]++; }

  const soma = { rating: new Float64Array(m), primeiro: new Float64Array(m), topo: new Float64Array(m), pos: new Float64Array(m) };
  const finais = jogadores.map(() => new Float64Array(n));
  const verd = new Float64Array(m), r = new Float64Array(m), jogou = new Float64Array(m), pontos = new Float64Array(m);

  for (let s = 0; s < n; s++) {
    for (let i = 0; i < m; i++) { verd[i] = r0[i] + sigma * normal(rnd); r[i] = r0[i]; jogou[i] = 0; pontos[i] = 0; }
    for (const g of conh) {
      const ib = idx.get(g.b), ip = idx.get(g.p);
      const rb = ib !== undefined ? r[ib] : g.rb, rp = ip !== undefined ? r[ip] : g.rp;
      const res = g.res ?? sortear(probs(modelo, ib !== undefined ? verd[ib] : g.rb, ip !== undefined ? verd[ip] : g.rp), rnd);
      if (ib !== undefined) { r[ib] += k * (res - esperadoFide(rb, rp)); jogou[ib]++; pontos[ib] += res; }
      if (ip !== undefined) { r[ip] += k * ((1 - res) - esperadoFide(rp, rb)); jogou[ip]++; pontos[ip] += 1 - res; }
    }
    for (let i = 0; i < m; i++) {
      const g = poisson(Math.max(0, jogadores[i].jogosAno * fracao - minhas[i]), rnd);
      for (let q = 0; q < g; q++) {
        const o = r0[i] + DP_ADVERSARIO * normal(rnd);
        const brancas = rnd() < 0.5;
        const pr = brancas ? probs(modelo, verd[i], o) : probs(modelo, o, verd[i]);
        const x = sortear(pr, rnd);
        const meu = brancas ? x : 1 - x;
        r[i] += k * (meu - esperadoFide(r[i], o));
        jogou[i]++; pontos[i] += meu;
      }
    }
    const ordem = [...Array(m).keys()].sort((a, b) => r[b] - r[a]);
    ordem.forEach((i, pos) => { soma.pos[i] += pos + 1; if (pos < topo) soma.topo[i]++; });
    soma.primeiro[ordem[0]]++;
    for (let i = 0; i < m; i++) { soma.rating[i] += r[i]; finais[i][s] = r[i]; }
  }

  const lista = jogadores.map((j, i) => {
    const f = Array.from(finais[i]).sort((a, b) => a - b);
    return {
      id: j.id, rating_esp: soma.rating[i] / n, p10: f[Math.floor(n * 0.1)], p90: f[Math.floor(n * 0.9)],
      primeiro: soma.primeiro[i] / n, topo: soma.topo[i] / n, posicao_media: soma.pos[i] / n
    };
  });
  if (!rastro) return lista;
  return {
    jogadores: lista,
    rastro: jogadores.map((j, i) => ({ id: j.id, rating: r[i], verdadeira: verd[i], partidas: jogou[i], pontos: pontos[i] }))
      .sort((a, b) => b.rating - a.rating)
  };
}

// Desvio da força verdadeira: o quanto a variação de rating em 12 meses dos jogadores do topo
// é maior do que a sorte das partidas explica. pares: [{ rating, jogos, variacao }].
export function calibrarSigma(pares, { modelo, ritmo, semente = 7 }) {
  if (pares.length < 20) return null;
  const obs = Math.sqrt(pares.reduce((s, p) => s + p.variacao ** 2, 0) / pares.length);
  const sim = simularRanking(pares.map((p, i) => ({ id: i, rating: p.rating, jogosAno: p.jogos })),
    { modelo, ritmo, sigma: 0, fracao: 1, n: 400, semente });
  // variância da sorte: média, entre jogadores, da variância simulada (aproximada pelo p10–p90)
  const sorte = Math.sqrt(sim.reduce((s, x) => s + ((x.p90 - x.p10) / 2.563) ** 2, 0) / sim.length);
  const sigma = Math.sqrt(Math.max(0, obs ** 2 - sorte ** 2));
  return { obs, sorte, sigma, jogadores: pares.length };
}
