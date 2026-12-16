// Modelo de uma partida de AoE2: chance de A vencer B dada a diferença de força (em pontos de
// Elo), o tipo de mapa e as civilizações.
//
//   logit P(A) = ln10/400 · (forçaA − forçaB + mapa) + civ(A, tipo) − civ(B, tipo) + afinidade
//
// - força: Elo de torneio misturado ao rating da ladder (engine/aoe2/elo.mjs).
// - mapa: cada jogador tem um desvio por dimensão do mapa (aberto, fechado, água, híbrido),
//   e o mapa é um vetor de pesos nessas dimensões (data/aoe2/mapas.csv), como as pistas da F1.
// - civ(c, tipo): força da civilização naquele tipo de mapa, em logit, medida na ladder de
//   alto nível (engine/aoe2/civs.mjs).
// - afinidade: quanto o jogador rende acima do esperado com aquela civ, encolhido para zero.

export const LN10_400 = Math.log(10) / 400;
export const DIMENSOES = ['aberto', 'fechado', 'agua', 'hibrido'];

export const sigmoide = (x) => 1 / (1 + Math.exp(-x));
export const logit = (p) => Math.log(p / (1 - p));

// Chance pela diferença de Elo pura.
export const chanceElo = (dif) => sigmoide(LN10_400 * dif);

// Desvio de mapa de um jogador: soma das dimensões do mapa pelos desvios dele.
export function desvioMapa(desvios, pesosMapa) {
  if (!desvios || !pesosMapa) return 0;
  let s = 0;
  for (const d of DIMENSOES) s += (desvios[d] ?? 0) * (pesosMapa[d] ?? 0);
  return s;
}

// Tipo dominante de um mapa (para a tabela de civs, que é por tipo).
export function tipoDoMapa(pesosMapa) {
  if (!pesosMapa) return 'aberto';
  let melhor = 'aberto', v = -Infinity;
  for (const d of DIMENSOES) if ((pesosMapa[d] ?? 0) > v) { v = pesosMapa[d] ?? 0; melhor = d; }
  return melhor;
}

// A: { forca, mapas: {aberto,...}, afinidade: {civ: logit} }
// contexto: { mapa: {aberto,...} | null, civA, civB, civs: { [tipo]: { [civ]: logit } } }
export function chancePartida(A, B, contexto = {}) {
  const { mapa = null, civA = null, civB = null, civs = null } = contexto;
  let x = LN10_400 * (A.forca - B.forca + desvioMapa(A.mapas, mapa) - desvioMapa(B.mapas, mapa));
  if (civs && (civA || civB)) {
    const tab = civs[tipoDoMapa(mapa)] ?? civs.aberto ?? {};
    x += (tab[civA] ?? 0) - (tab[civB] ?? 0);
    x += (A.afinidade?.[civA] ?? 0) - (B.afinidade?.[civB] ?? 0);
  }
  return sigmoide(x);
}

// Perda logarítmica de uma lista de { p, y }.
export function perdaLog(lista) {
  let s = 0;
  for (const { p, y } of lista) {
    const q = Math.min(1 - 1e-9, Math.max(1e-9, p));
    s -= y ? Math.log(q) : Math.log(1 - q);
  }
  return s / lista.length;
}
