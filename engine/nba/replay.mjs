// Passa todos os jogos disputados pelo modelo, em ordem, e devolve o estado de hoje e a
// probabilidade de antes de cada jogo (Elo puro e Elo + jogadores) para o backtest.
//
// No replay, a força dos jogadores de cada jogo usa quem de fato entrou em quadra (com os
// minutos projetados de antes do jogo). É a aproximação de saber o relatório de lesões antes
// da partida; o modelo publicado usa a lista de lesões de verdade.
import { novoEstadoElo, virarTemporadaElo, diferenca, probElo, atualizarElo, atualizarResiduo, PADRAO } from './modelo.mjs';
import { novoEstadoJog, virarTemporadaJog, registrarLinha, registrarAusencias, forcaTime, notaDoBox, PADRAO_JOG } from './jogadores.mjs';
import { ajustarRapm } from './rapm.mjs';

// Só a final da Copa da NBA fica fora da classificação; quartas e semifinais contam como jogos
// normais da temporada regular. "\bfinal" não pega "Quarterfinals" nem "Semifinals".
export const ehFinalDaCopa = (j) => /cup/i.test(j.nota ?? '') && /(championship|\bfinals?\b)/i.test(j.nota ?? '');

// rapm (opcional): { trechos: { temporada: [trecho com jogo] }, lambda, pesoAnterior, dias }.
// A cada `dias` dias as notas viram o RAPM dos trechos já disputados da temporada e da anterior
// (com peso `pesoAnterior`), puxado para a nota do box score.
export function replay(jogos, linhasPorJogo, coef, { p = PADRAO, pj = PADRAO_JOG, ate, rapm = null } = {}) {
  const elo = novoEstadoElo(p);
  const jog = novoEstadoJog(coef, pj);
  const previsoes = [];
  const feitosPorTemporada = {};
  let proximoRapm = null;
  const refazerRapm = (temporada) => {
    if (!rapm) return;
    const usar = [];
    for (const [t, peso] of [[temporada, 1], [temporada - 1, rapm.pesoAnterior ?? 0.5]]) {
      const feitos = feitosPorTemporada[t];
      if (!feitos || !peso) continue;
      for (const x of rapm.trechos[t] ?? []) if (feitos.has(x.jogo)) usar.push(peso === 1 ? x : { ...x, peso });
    }
    jog.rapm = null;
    jog.rapm = usar.length ? ajustarRapm(usar, (a) => notaDoBox(jog, a), { lambda: rapm.lambda ?? 2 }) : null;
  };
  for (const j of jogos) {
    if (j.placar_casa === null) continue;
    if (ate && j.data >= ate) break;
    if (rapm && (proximoRapm === null || j.data >= proximoRapm || jog.temporada !== j.temporada)) {
      if (jog.temporada !== j.temporada) { virarTemporadaJog(jog, j.temporada); }
      refazerRapm(j.temporada);
      const d = new Date(`${j.data}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + (rapm.dias ?? 14));
      proximoRapm = d.toISOString().slice(0, 10);
    }
    virarTemporadaElo(elo, j.temporada);
    virarTemporadaJog(jog, j.temporada);
    const linhas = linhasPorJogo?.[j.id];
    let forca = null;
    if (linhas?.length) {
      const so = (t) => new Set(linhas.filter((l) => l.time === t).map((l) => l.atleta));
      const po = !!(p.minutosPlayoff && j.tipo === 'PO');
      forca = { casa: forcaTime(jog, j.casa, { so: so(j.casa), playoff: po }), fora: forcaTime(jog, j.fora, { so: so(j.fora), playoff: po }) };
    }
    const dElo = diferenca(elo, j, null);
    const dJog = forca ? diferenca(elo, j, forca) : dElo;
    previsoes.push({
      id: j.id, temporada: j.temporada, tipo: j.tipo, data: j.data,
      prob_elo: probElo(dElo), prob: probElo(dJog), com_jogadores: !!forca,
      res: j.placar_casa > j.placar_fora ? 1 : 0, margem: j.placar_casa - j.placar_fora
    });
    if (forca) atualizarResiduo(elo, j, j.placar_casa - j.placar_fora, dJog);
    atualizarElo(elo, j, j.placar_casa - j.placar_fora);
    (feitosPorTemporada[j.temporada] ??= new Set()).add(j.id);
    if (linhas) {
      for (const l of linhas) registrarLinha(jog, l);
      for (const t of [j.casa, j.fora]) registrarAusencias(jog, t, new Set(linhas.filter((l) => l.time === t).map((l) => l.atleta)));
    }
  }
  // estado final: RAPM com tudo o que foi disputado
  if (rapm && jog.temporada !== null) refazerRapm(jog.temporada);
  return { elo, jog, previsoes };
}
