// Páginas da Wikipédia em inglês lidas pela ingestão: uma por prêmio e categoria, cada uma com a
// tabela de indicados e vencedores de todos os anos. `categoria` é a do Oscar que o prêmio
// antecipa; 'roteiro' (Globo de Ouro, que não separa original e adaptado) vale para as duas.
// O 4º campo separa as duas categorias do Globo (drama e comédia) que antecipam a mesma do Oscar.
export const PAGINAS = [
  ['oscar', 'filme', 'Academy Award for Best Picture'],
  ['oscar', 'direcao', 'Academy Award for Best Director'],
  ['oscar', 'ator', 'Academy Award for Best Actor'],
  ['oscar', 'atriz', 'Academy Award for Best Actress'],
  ['oscar', 'ator_coadj', 'Academy Award for Best Supporting Actor'],
  ['oscar', 'atriz_coadj', 'Academy Award for Best Supporting Actress'],
  ['oscar', 'roteiro_original', 'Academy Award for Best Original Screenplay'],
  ['oscar', 'roteiro_adaptado', 'Academy Award for Best Adapted Screenplay'],

  ['globo', 'filme', 'Golden Globe Award for Best Motion Picture – Drama', 'drama'],
  ['globo', 'filme', 'Golden Globe Award for Best Motion Picture – Musical or Comedy', 'comedia'],
  ['globo', 'direcao', 'Golden Globe Award for Best Director'],
  ['globo', 'ator', 'Golden Globe Award for Best Actor – Motion Picture Drama', 'drama'],
  ['globo', 'ator', 'Golden Globe Award for Best Actor – Motion Picture Musical or Comedy', 'comedia'],
  ['globo', 'atriz', 'Golden Globe Award for Best Actress – Motion Picture Drama', 'drama'],
  ['globo', 'atriz', 'Golden Globe Award for Best Actress – Motion Picture Comedy or Musical', 'comedia'],
  ['globo', 'ator_coadj', 'Golden Globe Award for Best Supporting Actor – Motion Picture'],
  ['globo', 'atriz_coadj', 'Golden Globe Award for Best Supporting Actress – Motion Picture'],
  ['globo', 'roteiro', 'Golden Globe Award for Best Screenplay'],

  ['cca', 'filme', "Critics' Choice Movie Award for Best Picture"],
  ['cca', 'direcao', "Critics' Choice Movie Award for Best Director"],
  ['cca', 'ator', "Critics' Choice Movie Award for Best Actor"],
  ['cca', 'atriz', "Critics' Choice Movie Award for Best Actress"],
  ['cca', 'ator_coadj', "Critics' Choice Movie Award for Best Supporting Actor"],
  ['cca', 'atriz_coadj', "Critics' Choice Movie Award for Best Supporting Actress"],
  ['cca', 'roteiro_original', "Critics' Choice Movie Award for Best Original Screenplay"],
  ['cca', 'roteiro_adaptado', "Critics' Choice Movie Award for Best Adapted Screenplay"],

  ['sag', 'filme', 'Screen Actors Guild Award for Outstanding Performance by a Cast in a Motion Picture'],
  ['sag', 'ator', 'Screen Actors Guild Award for Outstanding Performance by a Male Actor in a Leading Role'],
  ['sag', 'atriz', 'Screen Actors Guild Award for Outstanding Performance by a Female Actor in a Leading Role'],
  ['sag', 'ator_coadj', 'Screen Actors Guild Award for Outstanding Performance by a Male Actor in a Supporting Role'],
  ['sag', 'atriz_coadj', 'Screen Actors Guild Award for Outstanding Performance by a Female Actor in a Supporting Role'],
  ['dga', 'direcao', 'Directors Guild of America Award for Outstanding Directing – Feature Film'],
  ['pga', 'filme', 'Producers Guild of America Award for Best Theatrical Motion Picture'],
  ['wga', 'roteiro_original', 'Writers Guild of America Award for Best Original Screenplay'],
  ['wga', 'roteiro_adaptado', 'Writers Guild of America Award for Best Adapted Screenplay'],

  ['bafta', 'filme', 'BAFTA Award for Best Film'],
  ['bafta', 'direcao', 'BAFTA Award for Best Direction'],
  ['bafta', 'ator', 'BAFTA Award for Best Actor in a Leading Role'],
  ['bafta', 'atriz', 'BAFTA Award for Best Actress in a Leading Role'],
  ['bafta', 'ator_coadj', 'BAFTA Award for Best Actor in a Supporting Role'],
  ['bafta', 'atriz_coadj', 'BAFTA Award for Best Actress in a Supporting Role'],
  ['bafta', 'roteiro_original', 'BAFTA Award for Best Original Screenplay'],
  ['bafta', 'roteiro_adaptado', 'BAFTA Award for Best Adapted Screenplay']
];
