// Identidade de quem concorre: em categorias de atuação, a pessoa; nas demais (filme, direção,
// roteiros), o filme. Cada prêmio escreve os nomes do seu jeito na Wikipédia ("Chloe Zhao" e
// "Chloé Zhao", "Wicked: For Good"), então a chave tira acentos, pontuação e artigo inicial.

export const CATEGORIAS = ['filme', 'direcao', 'ator', 'atriz', 'ator_coadj', 'atriz_coadj', 'roteiro_original', 'roteiro_adaptado'];
// As outras categorias do Oscar (técnicas, trilha e canção, animação, internacional, documentário):
// todas do filme. Canção também vai pela chave do filme (duas canções do mesmo filme viram uma).
export const TECNICAS = ['fotografia', 'montagem', 'direcao_arte', 'figurino', 'maquiagem', 'som', 'efeitos', 'trilha', 'cancao', 'animacao', 'internacional', 'documentario'];
export const TODAS = [...CATEGORIAS, ...TECNICAS];
// Emmy (TV): séries e atuações principais. O ano é o da temporada de prêmios, como no cinema: o
// Emmy de setembro de 2027 fica no ano 2026, junto com o Globo de Ouro de janeiro de 2027.
export const TV = ['serie_drama', 'serie_comedia', 'serie_limitada', 'ator_drama', 'atriz_drama', 'ator_comedia', 'atriz_comedia', 'ator_limitada', 'atriz_limitada'];
export const PESSOAIS = new Set(['ator', 'atriz', 'ator_coadj', 'atriz_coadj', 'ator_drama', 'atriz_drama', 'ator_comedia', 'atriz_comedia', 'ator_limitada', 'atriz_limitada']);
// O prêmio que cada categoria prevê.
export const alvoDe = (categoria) => (TV.includes(categoria) ? 'emmy' : 'oscar');

const basico = (s) => (s ?? '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l')
  .toLowerCase().replace(/&/g, ' and ')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Subtítulo fora ("Precious: Based on the Novel..." = "Precious"): dentro do mesmo ano e categoria não colide.
export const chaveFilme = (s) => basico((s ?? '').split(':')[0]).replace(/^(the|a|an) /, '');
export const chavePessoa = (s) => basico(s).replace(/ (jr|sr|ii|iii)$/, '');
export const chaveDe = (categoria, { filme, pessoa }) => (PESSOAIS.has(categoria) ? chavePessoa(pessoa) : chaveFilme(filme));
