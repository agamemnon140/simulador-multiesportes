// Simulações de AoE2 no aparelho, com as mesmas funções do motor da projeção publicada:
//   tipo 'torneio'    "e se" de um torneio, com séries fixadas
//   tipo 'temporada'  uma temporada sorteada (n = 1): torneios e a ladder no fim do ano
import { simularTorneio } from '../../../engine/aoe2/torneio.mjs';
import { projetarLadder } from '../../../engine/aoe2/ladder.mjs';

self.onmessage = ({ data }) => {
  const { tipo, pedido } = data;
  if (tipo === 'temporada') {
    const { contas, semanas, gap, torneios, ctx, semente } = data;
    const ladder = projetarLadder(contas, { semanas, gap, n: 1, semente }).sort((a, b) => b.final - a.final);
    const ts = torneios.map((t, i) => simularTorneio(t, ctx, { n: 1, semente: semente + i + 1, rastro: true }).rastro);
    self.postMessage({ pedido, ladder, torneios: ts });
    return;
  }
  const { torneio, ctx, escolhas, n } = data;
  self.postMessage({ pedido, ...simularTorneio(torneio, ctx, { n, escolhas }) });
};
