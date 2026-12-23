// "E se" do Oscar e do Emmy no aparelho: o mesmo motor da projeção, reajustado com os vencedores que
// a pessoa escolheu para prêmios que ainda não saíram. Com `rastro`, uma cerimônia sorteada.
import csv from '../../../data/oscar/indicacoes.csv?raw';
import csvFilmes from '../../../data/oscar/filmes.csv?raw';
import { lerCsv } from '../../../engine/csv.mjs';
import { mulberry32 } from '../../../engine/rng.mjs';
import { TODAS, TV } from '../../../engine/oscar/dados.mjs';
import { prepararBase, preverCategoria, PRECURSORES } from '../../../engine/oscar/modelo.mjs';

let base = null;

// escolhas: { "premio|categoriaFonte|sub": chave } → por categoria prevista, { premio: [chaves] }.
function fixosDa(cat, escolhas) {
  const f = {};
  for (const [id, chave] of Object.entries(escolhas)) {
    const [p, cf] = id.split('|');
    if (PRECURSORES[cat].some(([pp, cc]) => pp === p && cc === cf)) (f[p] ??= []).push(chave);
  }
  return f;
}

// `categorias`: quais refazer (padrão: as do cinema e as do Emmy).
self.onmessage = ({ data }) => {
  const { ano, eventos, escolhas = {}, n = 4000, pedido, semente, rastro, categorias: quais = [...TODAS, ...TV] } = data;
  base ??= prepararBase(lerCsv(csv), lerCsv(csvFilmes));
  const todas = [...TODAS, ...TV];
  const categorias = quais.map((cat) => {
    const rnd = mulberry32((semente ?? 9900) + todas.indexOf(cat));
    const r = preverCategoria(base, cat, ano, eventos, { n, rnd, fixos: fixosDa(cat, escolhas), rastro });
    return {
      id: cat,
      candidatos: r.cands.map((c) => ({ chave: c.chave, ind: c.ind, venc: c.venc })),
      surpresa: { ind: r.foraInd, venc: r.foraVenc },
      rastro: r.rastro ?? null
    };
  });
  self.postMessage({ pedido, categorias });
};
