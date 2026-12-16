import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoEstado, atualizarSessao, virarTemporada, prever, carroDe, pilotoDe, PADRAO } from '../../engine/f1/modelo.mjs';

const grid = (gaps) => gaps.map((gap, i) => ({ piloto: `p${i}`, equipe: `t${i >> 1}`, gap }));

test('companheiros: o ganho de um é a perda do outro, e o carro leva a média', () => {
  const e = novoEstado({ ...PADRAO, usarPista: false });
  e.temporada = 2020;
  atualizarSessao(e, grid([0, 0.4, 1, 1, 1, 1, 1, 1]), 'x', 'q');
  const a = pilotoDe(e, 'p0').q - PADRAO.pilotoNovo, b = pilotoDe(e, 'p1').q - PADRAO.pilotoNovo;
  assert.ok(a < 0 && Math.abs(a + b) < 1e-12);
  assert.ok(carroDe(e, 't0').q < carroDe(e, 't1').q);
});

test('corrida mexe na distância quali→corrida, quali não', () => {
  const e = novoEstado({ ...PADRAO, usarPista: false });
  e.temporada = 2020;
  atualizarSessao(e, grid([0, 0, 1, 1, 1, 1, 1, 1]), 'x', 'q');
  assert.equal(carroDe(e, 't0').dc, 0);
  atualizarSessao(e, grid([0, 0, 1, 1, 1, 1, 1, 1]), 'x', 'c');
  assert.ok(carroDe(e, 't0').dc < 0);
  assert.ok(prever(e, 'p0', 't0', 'x', 'c') < prever(e, 'p0', 't0', 'x', 'q'));
});

test('virada de temporada puxa os carros para a média', () => {
  const e = novoEstado({ ...PADRAO, usarPista: false });
  e.temporada = 2018;
  for (let i = 0; i < 20; i++) atualizarSessao(e, grid([0, 0, 1, 1, 2, 2, 3, 3]), 'x', 'q');
  const antes = carroDe(e, 't3').q - carroDe(e, 't0').q;
  virarTemporada(e, 2019);
  const depois = carroDe(e, 't3').q - carroDe(e, 't0').q;
  assert.ok(Math.abs(depois - antes * (1 - PADRAO.regressao)) < 1e-9);
});
