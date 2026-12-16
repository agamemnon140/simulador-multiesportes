// Passa todos os jogos disputados pelo modelo, em ordem, e devolve o estado de hoje e a
// probabilidade de antes de cada jogo (Elo puro e Elo + jogadores) para o backtest.
//
// No replay, a força dos jogadores de cada jogo usa quem de fato entrou em quadra (com os
// minutos projetados de antes do jogo). É a aproximação de saber o relatório de lesões antes
// da partida; o modelo publicado usa a lista de lesões de verdade.
import { novoEstadoElo, virarTemporadaElo, diferenca, probElo, atualizarElo, atualizarResiduo, PADRAO } from './modelo.mjs';
import { novoEstadoJog, virarTemporadaJog, registrarLinha, registrarAusencias, forcaTime, PADRAO_JOG } from './jogadores.mjs';

export const ehFinalDaCopa = (j) => /cup/i.test(j.nota ?? '') && /(championship|final)/i.test(j.nota ?? '');

export function replay(jogos, linhasPorJogo, coef, { p = PADRAO, pj = PADRAO_JOG, ate } = {}) {
  const elo = novoEstadoElo(p);
  const jog = novoEstadoJog(coef, pj);
  const previsoes = [];
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    if (ate && j.data >= ate) break;
    virarTemporadaElo(elo, j.temporada);
    virarTemporadaJog(jog, j.temporada);
    const linhas = linhasPorJogo?.[j.id];
    let forca = null;
    if (linhas?.length) {
      const so = (t) => new Set(linhas.filter((l) => l.time === t).map((l) => l.atleta));
      forca = { casa: forcaTime(jog, j.casa, { so: so(j.casa) }), fora: forcaTime(jog, j.fora, { so: so(j.fora) }) };
    }
    const dElo = diferenca(elo, j, null);
    const dJog = forca ? diferenca(elo, j, forca) : dElo;
    previsoes.push({
      id: j.id, temporada: j.temporada, tipo: j.tipo, data: j.data,
      prob_elo: probElo(dElo), prob: probElo(dJog), com_jogadores: !!forca,
      res: j.placar_casa > j.placar_fora ? 1 : 0, margem: j.placar_casa - j.placar_fora
    });
    if (forca) atualizarResiduo(elo, j, j.placar_casa - j.placar_fora, dJog);
    atualizarElo(elo, j, j.placar_casa - j.placar_fora);
    if (linhas) {
      for (const l of linhas) registrarLinha(jog, l);
      for (const t of [j.casa, j.fora]) registrarAusencias(jog, t, new Set(linhas.filter((l) => l.time === t).map((l) => l.atleta)));
    }
  }
  return { elo, jog, previsoes };
}
