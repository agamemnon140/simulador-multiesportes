// "E se" do futebol no aparelho: a mesma simulação da liga da projeção publicada, com os
// resultados escolhidos.
import { simularLiga } from '../../../engine/futebol/temporada.mjs';
import { porId } from '../../../engine/futebol/competicoes.mjs';

self.onmessage = ({ data }) => {
  const { estado, liga, escolhas, n, pedido } = data;
  const r = simularLiga(estado.forca, porId[liga], estado.ligas[liga], estado.p, estado.gols, { n, escolhas });
  self.postMessage({ pedido, liga, ...r });
};
