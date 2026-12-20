import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../engine/rng.mjs';
import { prepararBase, eventosNosDados, candidatos, ajustarCondicional, ajustarLogistica, preverCategoria } from '../../engine/oscar/modelo.mjs';

// Mundo de brinquedo: em todo ano, quem vence o "dga" leva o Oscar de direção.
function mundo(anos, { comVencedorAtual = false } = {}) {
  const l = [];
  for (const a of anos) {
    for (let i = 0; i < 5; i++) {
      const filme = `F${a}-${i}`;
      const atual = a === anos.at(-1);
      l.push({ premio: 'dga', categoria: 'direcao', ano: a, filme, pessoa: `D${i}`, venceu: (!atual || comVencedorAtual) && i === a % 5 ? '1' : '0' });
      l.push({ premio: 'globo', categoria: 'direcao', ano: a, filme, pessoa: `D${i}`, venceu: '0' });
      if (!atual) l.push({ premio: 'oscar', categoria: 'direcao', ano: a, filme, pessoa: `D${i}`, venceu: i === a % 5 ? '1' : '0' });
    }
  }
  return l;
}

test('os eventos da temporada saem dos dados', () => {
  const base = prepararBase(mundo([2010, 2011]));
  assert.deepEqual(eventosNosDados(base, 2011), ['globo:ind', 'dga:ind']);
  assert.deepEqual(eventosNosDados(prepararBase(mundo([2010, 2011], { comVencedorAtual: true })), 2011), ['globo:ind', 'dga:ind', 'dga:venc']);
});

test('o logit condicional aprende o prêmio que sempre acerta', () => {
  const grupos = Array.from({ length: 20 }, (_, a) => ({ linhas: [0, 1, 2, 3, 4].map((i) => [i === a % 5 ? 1 : 0, 1]), vencedor: a % 5 }));
  const [bVenc, bInd] = ajustarCondicional(grupos, 2, 1);
  assert.ok(bVenc > 2);
  assert.ok(Math.abs(bInd) < 1e-6); // constante no grupo: não informa
});

test('a logística dá chance maior a quem tem a característica', () => {
  const linhas = [...Array(30)].map((_, i) => ({ v: [i % 2], y: i % 2 === 1 && i % 6 !== 1 ? 1 : 0 }));
  const b = ajustarLogistica(linhas, 1, 0.1);
  assert.ok(b[1] > 1);
});

test('e se: forçar o vencedor do DGA leva a chance do Oscar com ele', () => {
  const anos = Array.from({ length: 21 }, (_, i) => 2000 + i);
  const base = prepararBase(mundo(anos));
  const ev = eventosNosDados(base, 2020);
  const semEscolha = preverCategoria(base, 'direcao', 2020, ev, { n: 2000, rnd: mulberry32(1), opcoes: { desde: 2000 } });
  const chave = candidatos(base, 'direcao', 2020, ev).lista[2].chave;
  const comEscolha = preverCategoria(base, 'direcao', 2020, ev, { n: 2000, rnd: mulberry32(1), opcoes: { desde: 2000 }, fixos: { dga: [chave] } });
  const p = (r) => r.cands.find((c) => c.chave === chave).venc;
  assert.ok(p(comEscolha) > 2 * p(semEscolha));
  const soma = comEscolha.cands.reduce((s, c) => s + c.venc, 0) + comEscolha.foraVenc;
  assert.ok(Math.abs(soma - 1) < 1e-9);
});
