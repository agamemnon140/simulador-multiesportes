// Passa todos os jogos disputados pelo modelo, em ordem, e devolve o estado de hoje e a
// probabilidade de antes de cada jogo (o que o backtest avalia).
import { estadoInicial, processarJogo, virarTemporada, PADRAO } from './modelo.mjs';

export function replay(jogos, linhasQb, p = PADRAO, { ate } = {}) {
  const e = estadoInicial(p);
  const previsoes = [];
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    if (ate && j.data >= ate) break;
    const { prob, diff } = processarJogo(e, j, linhasQb);
    previsoes.push({ id: j.id, temporada: j.temporada, tipo: j.tipo, prob, diff,
      res: j.placar_casa > j.placar_fora ? 1 : j.placar_casa < j.placar_fora ? 0 : 0.5,
      linha_vegas: j.linha_vegas });
  }
  const corrente = Math.max(...jogos.map((j) => j.temporada));
  virarTemporada(e, corrente);
  return { estado: e, previsoes };
}
