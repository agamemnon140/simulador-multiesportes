// Notas de saque e devolução (etapa 2 da ATP). Cada jogador tem um excesso de saque `s` e um
// de devolução `r`, em fração de pontos, em relação à média da superfície. A chance de A ganhar
// um ponto sacando contra B é média_da_superfície + s_A − r_B. Depois de cada partida com
// estatística, os dois excessos andam na direção do que aconteceu, com passo que cai com a
// experiência (como o K do Elo) e peso pelo número de pontos jogados.
import { partida } from './pontos.mjs';

export const PADRAO_SAQUE = {
  peso: 0.3,               // peso dos pontos na mistura com o Elo (log-odds), escolhido em 2010–2017
  passoBase: 0.2, passoDesloc: 4, passoExpoente: 0.6, passoMin: 0.04, // escolhidos em 2010–2017
  pontosRef: 80,           // uma partida com 80 pontos sacados tem peso 1
  mediaInicial: { duro: 0.63, saibro: 0.6, grama: 0.66 },
  passoMedia: 0.002,       // a média de cada superfície também anda, devagar
  inicialS: 0, inicialR: 0,
  encolher: 0.75         // excessos × 0,75 na previsão: a cadeia de Markov amplia as diferenças (2010–2017)
};

const supDe = (s) => (s === 'carpete' ? 'duro' : s);
const limitar = (p) => Math.min(0.9, Math.max(0.3, p));

export function novoEstadoSaque(p = PADRAO_SAQUE) {
  return { p, jog: {}, media: { ...p.mediaInicial } };
}

function jog(e, id) {
  return (e.jog[id] ??= { s: e.p.inicialS, r: e.p.inicialR, n: 0 });
}

export function chancePonto(e, a, b, superficie) {
  const A = e.jog[a] ?? { s: e.p.inicialS, r: e.p.inicialR }, B = e.jog[b] ?? { s: e.p.inicialS, r: e.p.inicialR };
  const m = e.media[supDe(superficie)], k = e.p.encolher;
  return [limitar(m + k * (A.s - B.r)), limitar(m + k * (B.s - A.r))];
}

// Chance de A vencer B (e a partida inteira, se pedida).
export function probSaque(e, a, b, superficie, melhorDe = 3, { completo = false } = {}) {
  const [pA, pB] = chancePonto(e, a, b, superficie);
  const r = partida(pA, pB, { melhorDe, tiebreakFinal: melhorDe === 5 ? 10 : 7 });
  return completo ? { ...r, pA, pB } : r.vence;
}

const passo = (p, n) => Math.max(p.passoMin, p.passoBase / (n + p.passoDesloc) ** p.passoExpoente);

// Atualiza com uma partida que tem estatística. `m` no formato de engine/atp/dados.mjs.
export function atualizarSaque(e, m) {
  if (!m.v_saques || !m.p_saques || m.v_pontos_saque == null || m.p_pontos_saque == null) return false;
  const sup = supDe(m.superficie);
  const V = jog(e, m.vencedor_id), P = jog(e, m.perdedor_id);
  const m0 = e.media[sup];
  const pV = limitar(m0 + V.s - P.r), pP = limitar(m0 + P.s - V.r);
  const p = e.p;
  for (const [srv, ret, n, ganhos, prev] of [[V, P, m.v_saques, m.v_pontos_saque, pV], [P, V, m.p_saques, m.p_pontos_saque, pP]]) {
    const resid = ganhos / n - prev;
    const w = Math.min(2, n / p.pontosRef);
    srv.s += passo(p, srv.n) * w * resid;
    ret.r -= passo(p, ret.n) * w * resid;
    e.media[sup] += p.passoMedia * w * resid;
  }
  V.n++; P.n++;
  return true;
}
