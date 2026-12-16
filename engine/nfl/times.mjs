// Os 32 times da NFL, com conferência e divisão. As siglas antigas do nflverse viram a da
// franquia atual, para que o Elo atravesse mudanças de cidade.
export const TIMES = {
  BUF: ['AFC', 'Leste', 'Buffalo Bills'], MIA: ['AFC', 'Leste', 'Miami Dolphins'],
  NE: ['AFC', 'Leste', 'New England Patriots'], NYJ: ['AFC', 'Leste', 'New York Jets'],
  BAL: ['AFC', 'Norte', 'Baltimore Ravens'], CIN: ['AFC', 'Norte', 'Cincinnati Bengals'],
  CLE: ['AFC', 'Norte', 'Cleveland Browns'], PIT: ['AFC', 'Norte', 'Pittsburgh Steelers'],
  HOU: ['AFC', 'Sul', 'Houston Texans'], IND: ['AFC', 'Sul', 'Indianapolis Colts'],
  JAX: ['AFC', 'Sul', 'Jacksonville Jaguars'], TEN: ['AFC', 'Sul', 'Tennessee Titans'],
  DEN: ['AFC', 'Oeste', 'Denver Broncos'], KC: ['AFC', 'Oeste', 'Kansas City Chiefs'],
  LV: ['AFC', 'Oeste', 'Las Vegas Raiders'], LAC: ['AFC', 'Oeste', 'Los Angeles Chargers'],
  DAL: ['NFC', 'Leste', 'Dallas Cowboys'], NYG: ['NFC', 'Leste', 'New York Giants'],
  PHI: ['NFC', 'Leste', 'Philadelphia Eagles'], WAS: ['NFC', 'Leste', 'Washington Commanders'],
  CHI: ['NFC', 'Norte', 'Chicago Bears'], DET: ['NFC', 'Norte', 'Detroit Lions'],
  GB: ['NFC', 'Norte', 'Green Bay Packers'], MIN: ['NFC', 'Norte', 'Minnesota Vikings'],
  ATL: ['NFC', 'Sul', 'Atlanta Falcons'], CAR: ['NFC', 'Sul', 'Carolina Panthers'],
  NO: ['NFC', 'Sul', 'New Orleans Saints'], TB: ['NFC', 'Sul', 'Tampa Bay Buccaneers'],
  ARI: ['NFC', 'Oeste', 'Arizona Cardinals'], LA: ['NFC', 'Oeste', 'Los Angeles Rams'],
  SF: ['NFC', 'Oeste', 'San Francisco 49ers'], SEA: ['NFC', 'Oeste', 'Seattle Seahawks']
};

const ANTIGAS = { OAK: 'LV', SD: 'LAC', STL: 'LA', LAR: 'LA', WSH: 'WAS' };
export const franquia = (sigla) => ANTIGAS[sigla] ?? sigla;

export const conf = (t) => TIMES[t][0];
export const divisao = (t) => `${TIMES[t][0]} ${TIMES[t][1]}`;
export const nome = (t) => TIMES[t][2];
export const SIGLAS = Object.keys(TIMES);
export const DIVISOES = [...new Set(SIGLAS.map(divisao))];
