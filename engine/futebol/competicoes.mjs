// As competições do futebol europeu: o slug da ESPN, o código do football-data.co.uk e o
// papel de cada uma no modelo.
//   liga      uma das 11 ligas simuladas
//   segunda   segunda divisão das cinco grandes: só alimenta a força (de onde vêm os promovidos)
//   uefa      Champions, Europa League e Conference (e as fases prévias)
//   copa      copa nacional de um dos 11 países
// zonas: champions, europa, conference = vagas europeias de 2027-28 pela posição na liga, pela
// lista de acesso de 2027-28 (ranking de países de 2021-22 a 2025-26: Inglaterra, Itália, Espanha,
// Alemanha e França 1º a 5º; Portugal 6º; Holanda 7º; Bélgica 8º; Turquia 9º; Grécia 11º; Escócia
// fora dos 15; ver vagasPorRanking), com a vaga do campeão da copa nacional contada como a próxima posição
// da liga (a cascata das copas ainda não é simulada); inclui fases prévias. diretas: dessas vagas
// da Champions, quantas vão direto à fase de liga (1º a 4º do ranking, 4; 5º, 3; 6º, 2; 7º a 10º, 1). rebaixa = rebaixados
// diretos (null onde o regulamento tem playoffs que o modelo ainda não simula). split: a divisão da Escócia.
// playoffs: liga com fase final que o modelo ainda não simula (só a fase regular).
export const LIGAS = [
  { id: 'premier', slug: 'eng.1', fd: 'E0', pais: 'ENG', nome: 'Premier League', tipo: 'liga', clubes: 20, desempate: 'saldo', zonas: { champions: 4, diretas: 4, europa: 2, conference: 1, rebaixa: 3 } },
  { id: 'laliga', slug: 'esp.1', fd: 'SP1', pais: 'ESP', nome: 'LaLiga', tipo: 'liga', clubes: 20, desempate: 'direto', zonas: { champions: 4, diretas: 4, europa: 2, conference: 1, rebaixa: 3 } },
  { id: 'serie-a', slug: 'ita.1', fd: 'I1', pais: 'ITA', nome: 'Serie A', tipo: 'liga', clubes: 20, desempate: 'direto', zonas: { champions: 4, diretas: 4, europa: 2, conference: 1, rebaixa: 3 } },
  { id: 'bundesliga', slug: 'ger.1', fd: 'D1', pais: 'GER', nome: 'Bundesliga', tipo: 'liga', clubes: 18, desempate: 'saldo', zonas: { champions: 4, diretas: 4, europa: 2, conference: 1, rebaixa: 2 } },
  { id: 'ligue-1', slug: 'fra.1', fd: 'F1', pais: 'FRA', nome: 'Ligue 1', tipo: 'liga', clubes: 18, desempate: 'saldo', zonas: { champions: 4, diretas: 3, europa: 2, conference: 1, rebaixa: 2 } },
  { id: 'portugal', slug: 'por.1', fd: 'P1', pais: 'POR', nome: 'Liga Portugal', tipo: 'liga', clubes: 18, desempate: 'direto', zonas: { champions: 3, diretas: 2, europa: 2, conference: 1, rebaixa: 2 } },
  { id: 'holanda', slug: 'ned.1', fd: 'N1', pais: 'NED', nome: 'Eredivisie', tipo: 'liga', clubes: 18, desempate: 'saldo', zonas: { champions: 2, diretas: 1, europa: 2, conference: 1, rebaixa: 2 } },
  { id: 'belgica', slug: 'bel.1', fd: 'B1', pais: 'BEL', nome: 'Pro League (Bélgica)', tipo: 'liga', clubes: 16, desempate: 'saldo', zonas: { champions: 2, diretas: 1, europa: 2, conference: 1, rebaixa: null }, playoffs: true },
  { id: 'turquia', slug: 'tur.1', fd: 'T1', pais: 'TUR', nome: 'Süper Lig', tipo: 'liga', clubes: 18, desempate: 'direto', zonas: { champions: 2, diretas: 1, europa: 2, conference: 1, rebaixa: null } },
  { id: 'escocia', slug: 'sco.1', fd: 'SC0', pais: 'SCO', nome: 'Premiership (Escócia)', tipo: 'liga', clubes: 12, desempate: 'saldo', zonas: { champions: 2, diretas: 0, europa: 1, conference: 2, rebaixa: 1 }, split: { total: 38, grupo: 6 } },
  { id: 'grecia', slug: 'gre.1', fd: 'G1', pais: 'GRE', nome: 'Super League (Grécia)', tipo: 'liga', clubes: 14, desempate: 'direto', zonas: { champions: 2, diretas: 0, europa: 1, conference: 2, rebaixa: null }, playoffs: true }
];

export const COMPETICOES = [
  ...LIGAS,
  { id: 'eng2', slug: 'eng.2', pais: 'ENG', nome: 'Championship', tipo: 'segunda' },
  { id: 'esp2', slug: 'esp.2', pais: 'ESP', nome: 'LaLiga 2', tipo: 'segunda' },
  { id: 'ita2', slug: 'ita.2', pais: 'ITA', nome: 'Serie B', tipo: 'segunda' },
  { id: 'ger2', slug: 'ger.2', pais: 'GER', nome: '2. Bundesliga', tipo: 'segunda' },
  { id: 'fra2', slug: 'fra.2', pais: 'FRA', nome: 'Ligue 2', tipo: 'segunda' },
  { id: 'champions', slug: 'uefa.champions', nome: 'Champions League', tipo: 'uefa' },
  { id: 'europa', slug: 'uefa.europa', nome: 'Europa League', tipo: 'uefa' },
  { id: 'conference', slug: 'uefa.europa.conf', nome: 'Conference League', tipo: 'uefa' },
  { id: 'champions-q', slug: 'uefa.champions_qual', nome: 'Champions (fases prévias)', tipo: 'uefa' },
  { id: 'europa-q', slug: 'uefa.europa_qual', nome: 'Europa League (fases prévias)', tipo: 'uefa' },
  { id: 'conference-q', slug: 'uefa.europa.conf_qual', nome: 'Conference (fases prévias)', tipo: 'uefa' },
  { id: 'fa-cup', slug: 'eng.fa', pais: 'ENG', nome: 'FA Cup', tipo: 'copa' },
  { id: 'copa-liga-ing', slug: 'eng.league_cup', pais: 'ENG', nome: 'Copa da Liga Inglesa', tipo: 'copa' },
  { id: 'copa-do-rei', slug: 'esp.copa_del_rey', pais: 'ESP', nome: 'Copa do Rei', tipo: 'copa' },
  { id: 'coppa-italia', slug: 'ita.coppa_italia', pais: 'ITA', nome: 'Coppa Italia', tipo: 'copa' },
  { id: 'dfb-pokal', slug: 'ger.dfb_pokal', pais: 'GER', nome: 'Copa da Alemanha', tipo: 'copa' },
  { id: 'copa-franca', slug: 'fra.coupe_de_france', pais: 'FRA', nome: 'Copa da França', tipo: 'copa' },
  { id: 'taca-portugal', slug: 'por.taca.portugal', pais: 'POR', nome: 'Taça de Portugal', tipo: 'copa' },
  { id: 'copa-holanda', slug: 'ned.cup', pais: 'NED', nome: 'Copa da Holanda', tipo: 'copa' },
  { id: 'copa-belgica', slug: 'bel.cup', pais: 'BEL', nome: 'Copa da Bélgica', tipo: 'copa' },
  { id: 'copa-turquia', slug: 'tur.cup', pais: 'TUR', nome: 'Copa da Turquia', tipo: 'copa' },
  { id: 'copa-escocia', slug: 'sco.tennents', pais: 'SCO', nome: 'Copa da Escócia', tipo: 'copa' },
  { id: 'copa-grecia', slug: 'gre.cup', pais: 'GRE', nome: 'Copa da Grécia', tipo: 'copa' }
];

export const porId = Object.fromEntries(COMPETICOES.map((c) => [c.id, c]));

// Temporada europeia de uma data: de julho a junho, pelo ano de início.
export const temporadaDe = (data) => { const a = +data.slice(0, 4), m = +data.slice(5, 7); return m >= 7 ? a : a - 1; };

// Faixa de posições (1 = campeão) de cada copa da UEFA numa liga; extra = 1 quando o país leva a
// vaga extra na Champions (European Performance Spot), que empurra as outras vagas uma posição.
export function vagasDaLiga(zonas, extra = 0) {
  const c = zonas.champions + extra, e = c + zonas.europa, k = e + zonas.conference;
  return { champions: c, europa: e, conference: k };
}

// Vagas de um país pela posição dele no ranking de 5 anos (lista de acesso padrão da UEFA desde
// 2024-25): Champions, Europa League e Conference, fases prévias incluídas, com a vaga do
// campeão da copa contada dentro da Europa League.
export function vagasPorRanking(pos) {
  if (pos <= 5) return { champions: 4, europa: 2, conference: 1 };
  if (pos === 6) return { champions: 3, europa: 2, conference: 1 };
  if (pos <= 9) return { champions: 2, europa: 2, conference: 1 };
  return { champions: 2, europa: 1, conference: 2 };
}

