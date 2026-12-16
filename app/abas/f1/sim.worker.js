// "E se" da F1 no aparelho: a mesma simulação da projeção publicada, com resultados de GP
// fixados e ajustes de ritmo dos carros. Com `rastro`, uma temporada sorteada GP a GP; com
// `corrida`, um fim de semana sorteado (Q1–Q3 e corrida volta a volta; sprint se houver).
import { simularTemporada, corridaVoltaAVolta } from '../../../engine/f1/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, eventos, entrantes, escolhas, ajustes, n, pedido, semente, rastro, corrida, sprint } = data;
  if (corrida) {
    self.postMessage({ pedido, corrida: corridaVoltaAVolta(estado, entrantes, corrida, { semente, desvio: ajustes ?? {}, sprint }) });
    return;
  }
  const r = simularTemporada(estado, eventos, entrantes, { n, escolhas, ajustes, semente, rastro });
  self.postMessage({ pedido, ...r });
};
