// Conferência de cada franquia pela sigla atual da ESPN. O motor usa o id da ESPN, que
// atravessa mudanças de cidade; a sigla vem de data/nba/times.json.
export const LESTE = ['ATL', 'BOS', 'BKN', 'CHA', 'CHI', 'CLE', 'DET', 'IND', 'MIA', 'MIL', 'NY', 'ORL', 'PHI', 'TOR', 'WSH'];
export const OESTE = ['DAL', 'DEN', 'GS', 'HOU', 'LAC', 'LAL', 'MEM', 'MIN', 'NO', 'OKC', 'PHX', 'POR', 'SAC', 'SA', 'UTAH'];
export const confDaSigla = (s) => (LESTE.includes(s) ? 'Leste' : OESTE.includes(s) ? 'Oeste' : null);
