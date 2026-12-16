// "E se" da F1 no aparelho: a mesma simulação da projeção publicada, com resultados de GP
// fixados e ajustes de ritmo dos carros.
import { simularTemporada } from '../../../engine/f1/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, eventos, entrantes, escolhas, ajustes, n, pedido } = data;
  const r = simularTemporada(estado, eventos, entrantes, { n, escolhas, ajustes });
  self.postMessage({ pedido, ...r });
};
