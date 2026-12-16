// Modelo da NBA: Elo de time do 538 (versão anterior ao RAPTOR) misturado a uma força tirada
// dos jogadores que vão estar em quadra.
//
// Elo:      K 20, mando 100, margem ((m+3)^0,8)/(7,5+0,006·Δ), 75% da nota passa de uma
//           temporada para a outra. https://fivethirtyeight.com/features/how-we-calculate-nba-elo-ratings/
// Jogador:  nota de impacto por 48 minutos tirada do box score (coeficientes ajustados no
//           +/- em quadra, como o BPM; ver jogadores.mjs), puxada para a nota da temporada
//           anterior enquanto o jogador tem poucos minutos.
// Time:     soma das notas × minutos projetados / 240 = saldo esperado por 48 minutos,
//           convertido em Elo (28 pontos de Elo por ponto de saldo) e misturado ao Elo.
export const PADRAO = {
  k: 20,
  mando: 100,
  manter: 0.75,
  media: 1505,
  eloPorPonto: 28,
  pesoJogadores: 0.5,  // peso da força dos jogadores na diferença (o resto é o Elo)
  dpMargem: 12
};

export const probElo = (d) => 1 / (1 + 10 ** (-d / 400));

export function multMargem(margem, diffVencedor) {
  return (Math.abs(margem) + 3) ** 0.8 / (7.5 + 0.006 * diffVencedor);
}

export function novoEstadoElo(p = PADRAO) {
  return { elo: {}, temporada: null, p };
}

export const eloDe = (e, t) => e.elo[t] ?? e.p.media;

export function virarTemporadaElo(e, temporada) {
  if (e.temporada === temporada) return;
  if (e.temporada !== null) for (const t of Object.keys(e.elo)) e.elo[t] = e.elo[t] * e.p.manter + e.p.media * (1 - e.p.manter);
  e.temporada = temporada;
}

// Diferença do ponto de vista do mandante. `forca` = saldo esperado por 48 min de cada lado
// (dos jogadores); sem ela, só o Elo.
export function diferenca(e, j, forca) {
  const p = e.p;
  let d = eloDe(e, j.casa) - eloDe(e, j.fora);
  if (forca) d = (1 - p.pesoJogadores) * d + p.pesoJogadores * p.eloPorPonto * (forca.casa - forca.fora);
  if (!j.neutro) d += p.mando;
  return d;
}

export function atualizarElo(e, j, margemCasa) {
  const p = e.p;
  // A atualização usa só o Elo (com mando), como no 538.
  const d = eloDe(e, j.casa) - eloDe(e, j.fora) + (j.neutro ? 0 : p.mando);
  const prob = probElo(d);
  const res = margemCasa > 0 ? 1 : 0;
  const dv = margemCasa > 0 ? d : -d;
  const delta = p.k * multMargem(margemCasa, dv) * (res - prob);
  e.elo[j.casa] = eloDe(e, j.casa) + delta;
  e.elo[j.fora] = eloDe(e, j.fora) - delta;
}
