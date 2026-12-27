// Passa todos os jogos disputados pelo modelo, em ordem, e devolve o estado de hoje e a
// probabilidade de antes de cada jogo (o que o backtest avalia).
import { novaCampanha, agendar, encerrar, seedsTravados } from './travado.mjs';
import { estadoInicial, processarJogo, virarTemporada, PADRAO } from './modelo.mjs';

// Times com o seed travado no começo da semana de cada jogo da temporada regular (desde 2002, as
// divisões de hoje): { id do jogo: Set }. Só usa o que se sabia antes da semana.
export function travadosPorJogo(jogos, ate = null) {
  const porTemporada = {}, out = {};
  for (const j of jogos) if (j.tipo === 'REG' && j.temporada >= 2002) (porTemporada[j.temporada] ??= []).push(j);
  for (const [t, reg] of Object.entries(porTemporada)) {
    const c = novaCampanha();
    for (const j of reg) agendar(c, j.casa, j.fora);
    let semana = null, trav = new Set();
    for (const j of [...reg].sort((a, b) => a.semana - b.semana)) {
      if (j.semana !== semana) { semana = j.semana; trav = seedsTravados(c, +t >= 2020 ? 7 : 6); }
      out[j.id] = trav;
      if (j.placar_casa !== null && !(ate && j.data >= ate)) encerrar(c, j.casa, j.fora, j.placar_casa - j.placar_fora);
    }
  }
  return out;
}

export function replay(jogos, linhasQb, p = PADRAO, { ate } = {}) {
  const e = estadoInicial(p);
  const previsoes = [];
  const travados = p.travadoQb ? travadosPorJogo(jogos, ate) : {};
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    if (ate && j.data >= ate) break;
    const tr = travados[j.id];
    const desconto = tr?.size ? { casa: tr.has(j.casa) ? p.travadoQb : 0, fora: tr.has(j.fora) ? p.travadoQb : 0 } : null;
    const { prob, diff } = processarJogo(e, j, linhasQb, desconto);
    previsoes.push({ id: j.id, temporada: j.temporada, tipo: j.tipo, prob, diff,
      res: j.placar_casa > j.placar_fora ? 1 : j.placar_casa < j.placar_fora ? 0 : 0.5,
      linha_vegas: j.linha_vegas });
  }
  const corrente = Math.max(...jogos.map((j) => j.temporada));
  virarTemporada(e, corrente);
  return { estado: e, previsoes };
}
