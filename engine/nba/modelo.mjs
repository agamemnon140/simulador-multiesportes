// Modelo da NBA: Elo de time do 538 (versão anterior ao RAPTOR) misturado a uma força tirada
// dos jogadores que vão estar em quadra.
//
// Elo:      K 20, mando 60 (100 no 538), margem ((m+3)^0,8)/(7,5+0,006·Δ), 75% da nota passa de uma
//           temporada para a outra. https://fivethirtyeight.com/features/how-we-calculate-nba-elo-ratings/
// Jogador:  nota de impacto por 48 minutos tirada do box score (coeficientes ajustados no
//           +/- em quadra, como o BPM; ver jogadores.mjs), puxada para a nota da temporada
//           anterior enquanto o jogador tem poucos minutos.
// Time:     média das notas ponderada pelos minutos projetados = força (saldo por 48 min),
//           somada ao Elo com peso calibrado no backtest (eval/nba_backtest.mjs).
export const PADRAO = {
  k: 20,
  mando: 60,           // 100 no 538; o mando encolheu (backtest de 16/12/2026: 50–65 empatam em 2017–2021)
  manter: 0.75,
  media: 1505,
  eloPorPonto: 28,     // 28 pontos de Elo ≈ 1 ponto de linha
  pesoElo: 0.3,        // peso do Elo na diferença quando há força de jogadores (0,5 até a entrada do ajuste por time)
  eloPorForca: 70,     // pontos de Elo por ponto de força dos jogadores
  // (os dois calibrados em 2017–2021 e conferidos em 2022–2026, backtest de 16/12/2026)
  dpMargem: 12,
  minutosPlayoff: true,  // rotação de playoff (minutosDePlayoff) nos jogos de playoff (backtest de 16/12/2026)
  mandoPlayoff: null,    // mando nos playoffs (null = o mesmo da temporada)
  multPlayoff: 1,        // multiplica a diferença inteira nos playoffs
  kResiduo: 5,         // ajuste por time aprendido com o erro do modelo com jogadores
  // Posição travada (engine/nba/travado.mjs): o time poupa titulares. Medido em 2017–2026 com a
  // rotação projetada (na simulação) e com quem de fato jogou (no replay), eval/sem_objetivo.mjs.
  travado: 140,
  travadoJogou: 120,
  manterResiduo: 0.5   // quanto do ajuste passa de uma temporada para a outra
  // (os três escolhidos em 2022–2024 e conferidos em 2025–2026 e 2027, backtest de 16/12/2026)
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
  if (e.temporada !== null && e.res) for (const t of Object.keys(e.res)) e.res[t] *= e.p.manterResiduo;
  e.temporada = temporada;
}

// Diferença do ponto de vista do mandante. `forca` = saldo esperado por 48 min de cada lado
// (dos jogadores); sem ela, só o Elo. desconto = pontos de Elo que cada lado perde por já ter a
// posição travada.
export function diferenca(e, j, forca, desconto = null) {
  const p = e.p;
  let d = eloDe(e, j.casa) - eloDe(e, j.fora);
  if (forca) d = p.pesoElo * d + p.eloPorForca * (forca.casa - forca.fora) + (e.res?.[j.casa] ?? 0) - (e.res?.[j.fora] ?? 0);
  if (!j.neutro) d += j.tipo === 'PO' && p.mandoPlayoff !== null ? p.mandoPlayoff : p.mando;
  if (j.tipo === 'PO' && forca) d *= p.multPlayoff;
  if (desconto) d -= desconto.casa - desconto.fora;
  return d;
}

// Ajuste por time: o que os resultados mostram além do Elo e dos jogadores (defesa que o box
// score não vê, encaixe do elenco). Anda com o erro da previsão completa, como um Elo.
export function atualizarResiduo(e, j, margemCasa, dCompleta) {
  const p = e.p;
  if (!p.kResiduo) return;
  e.res ??= {};
  const res = margemCasa > 0 ? 1 : 0;
  const dv = margemCasa > 0 ? dCompleta : -dCompleta;
  const delta = p.kResiduo * multMargem(margemCasa, dv) * (res - probElo(dCompleta));
  e.res[j.casa] = (e.res[j.casa] ?? 0) + delta;
  e.res[j.fora] = (e.res[j.fora] ?? 0) - delta;
}

export function atualizarElo(e, j, margemCasa, desconto = null) {
  const p = e.p;
  // A atualização usa só o Elo (com mando), como no 538.
  const d = eloDe(e, j.casa) - eloDe(e, j.fora) + (j.neutro ? 0 : p.mando) - (desconto ? desconto.casa - desconto.fora : 0);
  const prob = probElo(d);
  const res = margemCasa > 0 ? 1 : 0;
  const dv = margemCasa > 0 ? d : -d;
  const delta = p.k * multMargem(margemCasa, dv) * (res - prob);
  e.elo[j.casa] = eloDe(e, j.casa) + delta;
  e.elo[j.fora] = eloDe(e, j.fora) - delta;
}
