// Simulações do xadrez no aparelho, com as mesmas funções do motor da projeção publicada:
//   tipo 'torneio'    "e se" de um torneio, com resultados fixados
//   tipo 'temporada'  uma temporada sorteada (n = 1, rastro): ranking de um ritmo e torneios
import { simularTorneio } from '../../../engine/xadrez/torneio.mjs';
import { simularRanking } from '../../../engine/xadrez/ranking.mjs';

self.onmessage = ({ data }) => {
  const { tipo, pedido } = data;
  if (tipo === 'temporada') {
    const { ritmo, jogadores, modelos, sigma, fracao, conhecidas, torneios, semente } = data;
    const rk = simularRanking(jogadores, { modelo: modelos[ritmo], ritmo, sigma, fracao, conhecidas, n: 1, semente, rastro: true });
    const ts = torneios.map((t, i) => ({ id: t.id, ...simularTorneio(t, modelos, { n: 1, semente: semente + i + 1, rastro: true }).rastro }));
    self.postMessage({ pedido, ranking: rk.rastro, torneios: ts });
    return;
  }
  const { torneio, modelos, escolhas, n } = data;
  self.postMessage({ pedido, ...simularTorneio(torneio, modelos, { n, escolhas }) });
};
