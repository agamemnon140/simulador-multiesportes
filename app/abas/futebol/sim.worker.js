// "E se" e "Uma temporada" do futebol no aparelho: a mesma simulação da projeção publicada.
import { simularLiga, simularUefa } from '../../../engine/futebol/temporada.mjs';
import { porId } from '../../../engine/futebol/competicoes.mjs';

self.onmessage = ({ data }) => {
  const { estado, liga, escolhas, n, pedido, rastro, semente } = data;
  const r = estado.uefa?.[liga]
    ? simularUefa(estado.forca, porId[liga], estado.uefa[liga], estado.p, estado.gols, { n, rastro, semente })
    : simularLiga(estado.forca, porId[liga], estado.ligas[liga], estado.p, estado.gols, { n, escolhas, rastro, semente });
  self.postMessage({ pedido, liga, ...r });
};
