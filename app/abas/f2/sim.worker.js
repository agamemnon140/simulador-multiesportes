// "E se" da F2 no aparelho: a mesma simulação da projeção publicada, com resultados de corrida
// longa fixados e ajustes de ritmo das equipes. Com `rastro`, uma temporada sorteada rodada a
// rodada; com `rodada`, um fim de semana sorteado (classificação, sprint e longa).
import { simularTemporada, rodadaSorteada } from '../../../engine/f2/temporada.mjs';

self.onmessage = ({ data }) => {
  const { estado, rodadas, entrantes, escolhas, ajustes, n, pedido, semente, rastro, rodada } = data;
  if (rodada) {
    self.postMessage({ pedido, rodada: rodadaSorteada(estado, entrantes, { semente, ajustes: ajustes ?? {} }) });
    return;
  }
  const r = simularTemporada(estado, rodadas, entrantes, { n, escolhas, ajustes, semente, rastro });
  self.postMessage({ pedido, ...r });
};
