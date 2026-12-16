// Passa as partidas reais pelo Elo, em ordem, e guarda a previsão de antes de cada uma.
import { novoEstado, jogador, atualizar, envelhecer, nascimento, PADRAO } from './modelo.mjs';
import { tipoPlacar } from './dados.mjs';

export function replay(partidas, p = PADRAO, { estado = null, guardar = false } = {}) {
  const e = estado ?? novoEstado(p);
  const previsoes = guardar ? [] : null;
  e.nasc ??= {};
  let ano = e.ano ?? null;
  for (const m of partidas) {
    const y = +m.data.slice(0, 4);
    if (ano !== null && y > ano) for (let a = ano + 1; a <= y; a++) envelhecer(e, a);
    ano = y;
    if (m.v_idade && e.nasc[m.vencedor_id] == null) e.nasc[m.vencedor_id] = nascimento(m.data, +m.v_idade);
    if (m.p_idade && e.nasc[m.perdedor_id] == null) e.nasc[m.perdedor_id] = nascimento(m.data, +m.p_idade);
    const tipo = tipoPlacar(m.placar);
    if (tipo === 'wo' || (tipo === 'abandono' && !e.p.contarAbandono)) continue;
    const v = jogador(e, m.vencedor_id, m.vencedor);
    const d = jogador(e, m.perdedor_id, m.perdedor);
    const nV = v.n, nD = d.n;
    const prob = atualizar(e, v, d, { superficie: m.superficie, melhorDe: m.melhor_de, nivel: m.nivel, data: m.data });
    if (guardar) previsoes.push({ id: m.id, data: m.data, nivel: m.nivel, superficie: m.superficie, prob, nV, nD, v_rank: m.v_rank, p_rank: m.p_rank, melhor_de: m.melhor_de });
  }
  e.ano = ano;
  return { estado: e, previsoes };
}
