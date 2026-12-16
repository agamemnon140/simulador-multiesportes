// "E se" da ATP no aparelho: a mesma simulação da temporada da projeção publicada, com os
// jogadores escolhidos fora do ano.
import { simularTemporada } from '../../../engine/atp/temporada.mjs';

self.onmessage = ({ data }) => {
  const { modelo, fora, n, pedido } = data;
  const r = simularTemporada(modelo, { n, fora });
  self.postMessage({ pedido, jogadores: r.jogadores, torneios: r.torneios });
};
