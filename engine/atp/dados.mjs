// Leitura das partidas da ATP (formato do Sackmann/TennisMyLife) para o formato enxuto do motor.

// Níveis do circuito principal. Fica de fora o que não é ATP (Challengers, Futures, qualifying).
export const NIVEIS = { G: 'Grand Slam', M: 'Masters 1000', F: 'ATP Finals', '500': 'ATP 500', '250': 'ATP 250', A: 'ATP', D: 'Copa Davis' };

export const COLUNAS_PARTIDAS = ['id', 'torneio_id', 'torneio', 'superficie', 'coberto', 'nivel', 'chave', 'data', 'ordem', 'rodada',
  'melhor_de', 'vencedor_id', 'vencedor', 'perdedor_id', 'perdedor', 'placar', 'v_seed', 'p_seed', 'v_entrada', 'p_entrada', 'v_rank', 'p_rank', 'v_idade', 'p_idade',
  'v_saques', 'v_pontos_saque', 'p_saques', 'p_pontos_saque'];

const SUPERFICIE = { Hard: 'duro', Clay: 'saibro', Grass: 'grama', Carpet: 'carpete' };

export function dataIso(aaaammdd) {
  const s = String(aaaammdd);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

// Uma linha da base vira uma partida enxuta, ou null se não for do circuito principal.
export function enxugar(l) {
  if (!NIVEIS[l.tourney_level] || !l.winner_id || !l.loser_id || !l.tourney_date) return null;
  return {
    id: `${l.tourney_id}-${l.match_num}`, torneio_id: l.tourney_id, torneio: l.tourney_name,
    superficie: SUPERFICIE[l.surface] ?? 'duro', coberto: l.indoor === 'I' ? 1 : 0, nivel: l.tourney_level,
    chave: +l.draw_size || '', data: dataIso(l.tourney_date), ordem: +l.match_num || 0, rodada: l.round,
    melhor_de: /next gen/i.test(l.tourney_name) ? 3 : +l.best_of || 3, vencedor_id: l.winner_id, vencedor: l.winner_name, perdedor_id: l.loser_id, perdedor: l.loser_name,
    placar: l.score, v_seed: l.winner_seed, p_seed: l.loser_seed, v_entrada: l.winner_entry, p_entrada: l.loser_entry,
    v_rank: +l.winner_rank || '', p_rank: +l.loser_rank || '',
    v_idade: +l.winner_age ? +(+l.winner_age).toFixed(2) : '', p_idade: +l.loser_age ? +(+l.loser_age).toFixed(2) : '',
    // pontos sacados e pontos ganhos no saque (1º + 2º saque), para o modelo de pontos
    v_saques: +l.w_svpt || '', v_pontos_saque: +l.w_svpt ? (+l.w_1stWon || 0) + (+l.w_2ndWon || 0) : '',
    p_saques: +l.l_svpt || '', p_pontos_saque: +l.l_svpt ? (+l.l_1stWon || 0) + (+l.l_2ndWon || 0) : ''
  };
}

// Partida do CSV enxuto para o motor (números já convertidos).
export function prepararPartidas(texto, lerCsv) {
  return lerCsv(texto).map((p) => ({
    ...p, coberto: +p.coberto, chave: +p.chave || null, ordem: +p.ordem, melhor_de: +p.melhor_de,
    v_rank: p.v_rank === '' ? null : +p.v_rank, p_rank: p.p_rank === '' ? null : +p.p_rank,
    v_idade: p.v_idade ? +p.v_idade : null, p_idade: p.p_idade ? +p.p_idade : null,
    v_saques: +p.v_saques || null, v_pontos_saque: p.v_pontos_saque === '' || p.v_pontos_saque == null ? null : +p.v_pontos_saque,
    p_saques: +p.p_saques || null, p_pontos_saque: p.p_pontos_saque === '' || p.p_pontos_saque == null ? null : +p.p_pontos_saque
  }));
}

// Placar: W.O. não conta para o Elo; abandono (RET) e desclassificação ficam marcados.
export function tipoPlacar(placar) {
  const s = String(placar ?? '').toUpperCase();
  if (s.includes('W/O') || s.includes('WALKOVER') || s.trim() === '') return 'wo';
  if (s.includes('RET') || s.includes('ABD') || s.includes('DEF')) return 'abandono';
  return 'normal';
}

// Chave de nome para casar a ESPN com a base: sem acento, minúsculas, só letras.
export function chaveDeNome(nome) {
  return String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
}
