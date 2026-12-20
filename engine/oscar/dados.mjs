// Identidade de quem concorre: em categorias de atuação, a pessoa; nas demais (filme, direção,
// roteiros), o filme. Cada prêmio escreve os nomes do seu jeito na Wikipédia ("Chloe Zhao" e
// "Chloé Zhao", "Wicked: For Good"), então a chave tira acentos, pontuação e artigo inicial.

export const CATEGORIAS = ['filme', 'direcao', 'ator', 'atriz', 'ator_coadj', 'atriz_coadj', 'roteiro_original', 'roteiro_adaptado'];
export const PESSOAIS = new Set(['ator', 'atriz', 'ator_coadj', 'atriz_coadj']);

const basico = (s) => (s ?? '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l')
  .toLowerCase().replace(/&/g, ' and ')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Subtítulo fora ("Precious: Based on the Novel..." = "Precious"): dentro do mesmo ano e categoria não colide.
export const chaveFilme = (s) => basico((s ?? '').split(':')[0]).replace(/^(the|a|an) /, '');
export const chavePessoa = (s) => basico(s).replace(/ (jr|sr|ii|iii)$/, '');
export const chaveDe = (categoria, { filme, pessoa }) => (PESSOAIS.has(categoria) ? chavePessoa(pessoa) : chaveFilme(filme));
