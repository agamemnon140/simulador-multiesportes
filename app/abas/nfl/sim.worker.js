// "E se" e "Uma temporada" da NFL no aparelho, com a mesma simulação da projeção publicada.
import { simularTemporada } from '../../../engine/nfl/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, jogos, escolhas, qbs, n, pedido, rastro, semente } = data;
  const r = simularTemporada(estado, jogos, { n, escolhas, qbs, rastro, semente });
  self.postMessage({ pedido, ...r });
};
