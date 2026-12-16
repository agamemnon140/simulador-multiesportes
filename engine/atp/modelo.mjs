// Elo do tênis no modelo do FiveThirtyEight (Kovalchik 2016, "Elo 538"):
//   - K decrescente com o número de partidas do jogador: K = 250 / (partidas + 5)^0,4
//   - uma nota geral e uma por superfície; a previsão usa a média das duas
//   - nos Slams (melhor de 5) a chance de melhor de 3 é convertida pela chance por set
//   - a diferença de notas encolhe 20% na previsão (calibração medida no backtest)
//   - na virada do ano a nota anda o que a idade costuma render (curva medida na base)
// Sem mando, sem margem: só quem venceu.
import { CURVA_IDADE } from './curva_idade.mjs';

export const PADRAO = {
  inicial: 1500,
  kBase: 250, kDesloc: 5, kExpoente: 0.4,
  pesoSuperficie: 0.5,   // peso da nota de superfície na previsão
  multSlam: 1.1,         // K maior nos Slams (o 538 usava 1,1)
  ajusteMelhorDe5: true,
  contarAbandono: true,  // partida com abandono atualiza o Elo (W.O. nunca)
  curvaIdade: CURVA_IDADE,
  fatorIdade: 0.75,      // fração da curva de idade aplicada na virada do ano (ajustado em 2010–2017)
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

// Idade: na virada do ano, a nota de cada jogador anda o que a idade dele costuma render no
// ano seguinte (curva medida na base, ver eval/atp_idade.mjs), vezes `fatorIdade`.
export function deltaIdade(curva, idade) {
  if (!curva || idade == null) return 0;
  const a = Math.min(36, Math.max(18, Math.floor(idade)));
  return curva[a] ?? 0;
}

// Ano de nascimento (decimal) a partir da idade numa data.
export const nascimento = (data, idade) => +data.slice(0, 4) + (Date.parse(`${data}T00:00:00Z`) - Date.UTC(+data.slice(0, 4), 0, 1)) / (365.25 * 864e5) - idade;

// Virada para o ano `ano`: idade em 1º de janeiro = ano − nascimento.
export function envelhecer(estado, ano) {
  const { curvaIdade, fatorIdade } = estado.p;
  if (!curvaIdade || !fatorIdade) return;
  for (const j of Object.values(estado.jog)) {
    const nasc = estado.nasc?.[j.id];
    if (nasc == null) continue;
    const d = fatorIdade * deltaIdade(curvaIdade, ano - nasc);
    if (!d) continue;
    j.elo += d;
    for (const s of SUPERFICIES) j.sup[s] += d;
  }
}
