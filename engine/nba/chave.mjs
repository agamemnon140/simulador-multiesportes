// Simulador da chave da NBA a partir de seeds escolhidos (1 a 10 de cada conferência): play-in,
// três rodadas de conferência e as Finais, tudo em melhor de sete (mando 2-2-1-1-1), com o Elo de
// agora, a força de playoff de cada time (rotação curta, quem volta de lesão) e o Elo andando
// dentro de cada simulação.
//
// escolhas fixa vencedores: { 'PI78|Leste': siglaOuId, 'S|alto|baixo': id }.
import { mulberry32, normal } from '../rng.mjs';
import { diferenca, probElo, atualizarElo } from './modelo.mjs';

const MANDOS = [0, 0, 1, 1, 0, 1, 0]; // 0 = quem tem o mando da série

export const idSerie = (alto, baixo) => `S|${alto}|${baixo}`;

// Chance de `alto` (com mando) vencer a série de 7, jogo a jogo com Elo fixo.
export function probSerie(elo, forca, alto, baixo) {
  const pCasa = probElo(diferenca(elo, { casa: alto, fora: baixo, tipo: 'PO' }, { casa: forca[alto], fora: forca[baixo] }));
  const pFora = 1 - probElo(diferenca(elo, { casa: baixo, fora: alto, tipo: 'PO' }, { casa: forca[baixo], fora: forca[alto] }));
  // estados (vitórias de alto, de baixo) → probabilidade
  let estados = new Map([['0|0', 1]]);
  let venceu = 0;
  for (let k = 0; k < 7; k++) {
    const p = MANDOS[k] === 0 ? pCasa : pFora;
    const prox = new Map();
    for (const [chave, pr] of estados) {
      const [a, b] = chave.split('|').map(Number);
      if (a + 1 === 4) venceu += pr * p; else prox.set(`${a + 1}|${b}`, (prox.get(`${a + 1}|${b}`) ?? 0) + pr * p);
      if (b + 1 < 4) prox.set(`${a}|${b + 1}`, (prox.get(`${a}|${b + 1}`) ?? 0) + pr * (1 - p));
    }
    estados = prox;
  }
  return venceu;
}

export function probJogo(elo, forca, casa, fora) {
  return probElo(diferenca(elo, { casa, fora, tipo: 'PO' }, { casa: forca[casa], fora: forca[fora] }));
}

// seeds: { Leste: [10 ids], Oeste: [10 ids] }; forca: { id: força de playoff }; vitorias: { id:
// vitórias projetadas } (decide o mando nas Finais).
export function simularChave(elo, forca, seeds, { n = 10000, semente = 2027, escolhas = {}, dpForca = 0.8, vitorias = {} } = {}) {
  const rnd = mulberry32(semente);
  const todos = [...seeds.Leste, ...seeds.Oeste];
  const res = Object.fromEntries(todos.map((t) => [t, { playoffs: 0, semis: 0, final_conf: 0, final: 0, titulo: 0 }]));
  for (let i = 0; i < n; i++) {
    const e = { ...elo, elo: { ...elo.elo } };
    const desvio = Object.fromEntries(todos.map((t) => [t, dpForca * normal(rnd)]));
    const jogo = (casa, fora) => {
      const j = { casa, fora, tipo: 'PO' };
      const d = diferenca(e, j, { casa: forca[casa] + desvio[casa], fora: forca[fora] + desvio[fora] });
      const ganhou = rnd() < probElo(d);
      const m = (ganhou ? 1 : -1) * Math.max(1, Math.abs(Math.round(d / e.p.eloPorPonto + e.p.dpMargem * normal(rnd))));
      atualizarElo(e, j, m);
      return m > 0 ? casa : fora;
    };
    const unico = (chave, casa, fora) => escolhas[chave] ?? jogo(casa, fora);
    const serie = (alto, baixo) => {
      const fixo = escolhas[idSerie(alto, baixo)];
      if (fixo) return fixo;
      let va = 0, vb = 0, k = 0;
      while (va < 4 && vb < 4) {
        const casaAlto = MANDOS[k++] === 0;
        const v = casaAlto ? jogo(alto, baixo) : jogo(baixo, alto);
        if (v === alto) va++; else vb++;
      }
      return va === 4 ? alto : baixo;
    };
    const campeoes = {};
    for (const c of ['Leste', 'Oeste']) {
      const s = seeds[c];
      const v78 = unico(`PI78|${c}`, s[6], s[7]);
      const p78 = v78 === s[6] ? s[7] : s[6];
      const v910 = unico(`PI910|${c}`, s[8], s[9]);
      const oitavo = unico(`PI8|${c}`, p78, v910);
      const oito = [...s.slice(0, 6), v78, oitavo];
      for (const t of oito) res[t].playoffs++;
      const sd = (t) => oito.indexOf(t);
      const par = (a, b) => (sd(a) < sd(b) ? serie(a, b) : serie(b, a));
      const r1 = [par(oito[0], oito[7]), par(oito[3], oito[4]), par(oito[2], oito[5]), par(oito[1], oito[6])];
      for (const t of r1) res[t].semis++;
      const r2 = [par(r1[0], r1[1]), par(r1[2], r1[3])];
      for (const t of r2) res[t].final_conf++;
      campeoes[c] = par(r2[0], r2[1]);
      res[campeoes[c]].final++;
    }
    const [a, b] = [campeoes.Leste, campeoes.Oeste];
    const alto = (vitorias[a] ?? 0) >= (vitorias[b] ?? 0) ? a : b;
    res[serie(alto, alto === a ? b : a)].titulo++;
  }
  for (const t of todos) for (const k of Object.keys(res[t])) res[t][k] /= n;
  return res;
}
