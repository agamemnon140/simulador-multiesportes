// Elo do tênis no modelo do FiveThirtyEight (Kovalchik 2016, "Elo 538"):
//   - K decrescente com o número de partidas do jogador: K = 250 / (partidas + 5)^0,4
//   - uma nota geral e uma por superfície; a previsão usa a média das duas
//   - nos Slams (melhor de 5) a chance de melhor de 3 é convertida pela chance por set
//   - a diferença de notas encolhe 20% na previsão (calibração medida no backtest)
// Sem mando, sem margem: só quem venceu.

export const PADRAO = {
  inicial: 1500,
  kBase: 250, kDesloc: 5, kExpoente: 0.4,
  pesoSuperficie: 0.5,   // peso da nota de superfície na previsão
  multSlam: 1.1,         // K maior nos Slams (o 538 usava 1,1)
  ajusteMelhorDe5: true,
  contarAbandono: true,  // partida com abandono atualiza o Elo (W.O. nunca)
  escala: 0.8            // diferença de Elo × 0,8 na previsão: o Elo puro é confiante demais
                         // (medido em 2010–2017, conferido em 2018–2026; ver eval/atp_backtest.mjs)
};

export const SUPERFICIES = ['duro', 'saibro', 'grama'];

export function probElo(diff) {
  return 1 / (1 + 10 ** (-diff / 400));
}

// Chance por set que dá a chance p numa melhor de 3; e dela a chance numa melhor de 5.
export function setDeMelhorDe3(p) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 50; i++) {
    const s = (lo + hi) / 2;
    if (s * s * (3 - 2 * s) < p) lo = s; else hi = s;
  }
  return (lo + hi) / 2;
}
export function melhorDe5(p) {
  const s = setDeMelhorDe3(p);
  return s ** 3 * (10 - 15 * s + 6 * s * s);
}

export function novoEstado(p = PADRAO) {
  return { p, jog: {} };
}

// Jogador no estado: nota geral, notas por superfície e contagem de partidas.
export function jogador(estado, id, nome) {
  let j = estado.jog[id];
  if (!j) {
    const i = estado.p.inicial;
    j = estado.jog[id] = { id, nome, elo: i, n: 0, sup: { duro: i, saibro: i, grama: i }, nSup: { duro: 0, saibro: 0, grama: 0 }, ultima: null };
  } else if (nome) j.nome = nome;
  return j;
}

const supModelo = (s) => (s === 'carpete' ? 'duro' : s);

// Nota usada na previsão numa superfície.
export function notaEm(estado, j, superficie) {
  const w = estado.p.pesoSuperficie;
  return (1 - w) * j.elo + w * j.sup[supModelo(superficie)];
}

// Chance de a vencer b numa superfície, em melhor de 3 ou de 5.
export function probPartida(estado, a, b, superficie, melhorDe = 3) {
  const p = probElo((notaEm(estado, a, superficie) - notaEm(estado, b, superficie)) * estado.p.escala);
  return melhorDe === 5 && estado.p.ajusteMelhorDe5 ? melhorDe5(p) : p;
}

const kDe = (p, n) => p.kBase / (n + p.kDesloc) ** p.kExpoente;

// Atualiza o estado com uma partida (vencedor v, perdedor d). Devolve a chance prévia do vencedor.
export function atualizar(estado, v, d, { superficie, melhorDe = 3, nivel, data }) {
  const p = estado.p;
  const prob = probPartida(estado, v, d, superficie, melhorDe);
  const s = supModelo(superficie);
  const mult = nivel === 'G' ? p.multSlam : 1;
  const eG = probElo(v.elo - d.elo);
  const eS = probElo(v.sup[s] - d.sup[s]);
  const kv = kDe(p, v.n) * mult, kd = kDe(p, d.n) * mult;
  const ksv = kDe(p, v.nSup[s]) * mult, ksd = kDe(p, d.nSup[s]) * mult;
  v.elo += kv * (1 - eG); d.elo -= kd * (1 - eG);
  v.sup[s] += ksv * (1 - eS); d.sup[s] -= ksd * (1 - eS);
  v.n++; d.n++; v.nSup[s]++; d.nSup[s]++;
  if (data) { v.ultima = data; d.ultima = data; }
  return prob;
}
