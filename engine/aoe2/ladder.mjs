// Projeção da ladder 1v1 Random Map até uma data (o fim do ano): quem termina em 1º.
//
// Cada conta tem o rating de hoje (R) e uma força verdadeira (F), estimada pela média dos
// ratings recentes (a ladder oscila em torno da força). A cada semana:
//   - F anda um passo aleatório (desvio `passo`, a mudança real de nível);
//   - a conta joga n ~ Poisson(ritmo) partidas, no ritmo das últimas semanas;
//   - os adversários ficam `gap` pontos abaixo do rating dela (o matchmaking do topo), e têm
//     força igual ao próprio rating; a chance de vitória vem de F, o ganho de rating do Elo
//     da ladder (K = 32 sobre o esperado pelo rating).
// Quem para de jogar fica parado. Só a conta principal de cada jogador conta.
import { mulberry32, normal } from '../rng.mjs';
import { chanceElo } from './modelo.mjs';

export const SEMENTE = 20261216;

function poisson(l, rnd) {
  if (l <= 0) return 0;
  if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * normal(rnd)));
  const L = Math.exp(-l);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}

function binomial(n, p, rnd) {
  if (n > 40) return Math.min(n, Math.max(0, Math.round(n * p + Math.sqrt(n * p * (1 - p)) * normal(rnd))));
  let k = 0;
  for (let i = 0; i < n; i++) if (rnd() < p) k++;
  return k;
}

// contas: [{ id, nome, rating, forca, ritmo }] (ritmo = partidas por semana)
// opcoes: { semanas, n, K, gap, passo, semente, topo }
export function projetarLadder(contas, { semanas, n = 5000, K = 32, gap = 60, passo = 8, semente = SEMENTE, topo = 10 } = {}) {
  const rnd = mulberry32(semente);
  const m = contas.length;
  const primeiro = new Float64Array(m), topN = new Float64Array(m), soma = new Float64Array(m), top5 = new Float64Array(m);
  const R = new Float64Array(m), F = new Float64Array(m);
  const E = chanceElo(gap);
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < m; i++) { R[i] = contas[i].rating; F[i] = contas[i].forca; }
    for (let w = 0; w < semanas; w++) {
      for (let i = 0; i < m; i++) {
        F[i] += passo * normal(rnd);
        const jogos = poisson(contas[i].ritmo, rnd);
        if (!jogos) continue;
        // a semana em duas metades, para o rating reagir dentro dela
        let resto = jogos;
        while (resto > 0) {
          const k = Math.min(resto, Math.ceil(jogos / 2));
          const p = chanceElo(F[i] - R[i] + gap);
          const v = binomial(k, p, rnd);
          R[i] += K * (v - k * E);
          resto -= k;
        }
      }
    }
    const ordem = [...R.keys()].sort((a, b) => R[b] - R[a]);
    primeiro[ordem[0]]++;
    for (let j = 0; j < Math.min(5, m); j++) top5[ordem[j]]++;
    for (let j = 0; j < Math.min(topo, m); j++) topN[ordem[j]]++;
    for (let i = 0; i < m; i++) soma[i] += R[i];
  }
  return contas.map((c, i) => ({
    id: c.id, nome: c.nome, rating: c.rating, forca: Math.round(c.forca), ritmo: c.ritmo,
    primeiro: primeiro[i] / n, top5: top5[i] / n, top10: topN[i] / n, final: Math.round(soma[i] / n)
  })).sort((a, b) => b.primeiro - a.primeiro || b.final - a.final);
}

// Força e ritmo de uma conta pelo histórico semanal [{ semana, rating, jogos }] (crescente).
// Força = média dos ratings das últimas `janela` semanas com jogo, ponderada pelos jogos.
export function forcaERitmo(hist, hoje, { janela = 12, semanasRitmo = 8 } = {}) {
  const recentes = hist.filter((h) => h.jogos > 0).slice(-janela);
  if (!recentes.length) return null;
  let s = 0, w = 0;
  for (const h of recentes) { s += h.rating * h.jogos; w += h.jogos; }
  const corte = new Date(new Date(hoje).getTime() - semanasRitmo * 7 * 864e5).toISOString().slice(0, 10);
  const jogosRecentes = hist.filter((h) => h.semana >= corte).reduce((a, h) => a + h.jogos, 0);
  return { forca: s / w, ritmo: jogosRecentes / semanasRitmo };
}
