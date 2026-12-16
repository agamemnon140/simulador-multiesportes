// "E se" e "Uma temporada" da NBA no aparelho, com a mesma simulação da projeção publicada.
import { simularTemporada } from '../../../engine/nba/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, jogos, escolhas, tirados, n, pedido, rastro, semente } = data;
  const r = simularTemporada(estado.elo, estado.jog, jogos, estado.conf, { n, escolhas, tirados: [...tirados, ...(estado.fora_temporada ?? [])], lesionados: estado.lesionados, voltam: estado.voltam ?? {}, hoje: estado.hoje, rastro, semente });
  self.postMessage({ pedido, ...r });
};
