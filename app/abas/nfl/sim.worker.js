// "E se" da NFL no aparelho: a mesma simulação da projeção publicada, com os vencedores
// escolhidos e os QBs trocados.
import { simularTemporada } from '../../../engine/nfl/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, jogos, escolhas, qbs, n, pedido } = data;
  const r = simularTemporada(estado, jogos, { n, escolhas, qbs });
  self.postMessage({ pedido, ...r });
};
