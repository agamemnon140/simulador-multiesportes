// "E se" da NBA no aparelho: a mesma simulação da projeção publicada, com vencedores
// escolhidos e jogadores tirados da rotação.
import { simularTemporada } from '../../../engine/nba/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, jogos, escolhas, tirados, n, pedido } = data;
  const r = simularTemporada(estado.elo, estado.jog, jogos, estado.conf, { n, escolhas, tirados, lesionados: estado.lesionados });
  self.postMessage({ pedido, ...r });
};
