// "E se" e "Uma Copa" da Copa Feminina no aparelho: a mesma simulação da projeção publicada,
// com os resultados escolhidos.
import { simularCopa } from '../../../engine/copa-feminina/copa.mjs';

self.onmessage = ({ data }) => {
  const { estado, escolhas, n, pedido, rastro, semente } = data;
  const r = simularCopa(estado.forca, estado.torneio, estado.p, { n, reais: new Map(estado.reais), escolhas, rastro, semente });
  self.postMessage({ pedido, ...r });
};
