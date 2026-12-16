import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoEstado, PADRAO, atualizarSessao, pilotoDe, equipeDe, virarTemporada, prever } from '../../engine/f2/modelo.mjs';

const sessao = (tipo, gaps) => ({ tipo, obs: gaps.map(([piloto, equipe, gap, grid = null]) => ({ piloto, equipe, gap, grid })) });

test('quem bate o companheiro sobe; a equipe leva a média dos dois', () => {
  const e = novoEstado(PADRAO);
  virarTemporada(e, 2026);
  const s = sessao('q', [['a1', 'A', 0], ['a2', 'A', 0.4], ['b1', 'B', 0.3], ['b2', 'B', 0.3], ['c1', 'C', 0.6], ['c2', 'C', 0.6]]);
  atualizarSessao(e, s);
  assert.ok(pilotoDe(e, 'a1').q < pilotoDe(e, 'a2').q);
  assert.ok(equipeDe(e, 'A').q < equipeDe(e, 'C').q);
  assert.equal(pilotoDe(e, 'b1').q, pilotoDe(e, 'b2').q);
});

test('na sprint, largar atrás explica parte da diferença', () => {
  const p = { ...PADRAO, gradeSprint: 0.05 };
  const e = novoEstado(p);
  virarTemporada(e, 2026);
  // a1 largou em 10º e chegou 0,45% atrás de a2, que largou em 1º: com a grade, quase empate
  const obs = [['a1', 'A', 0.45, 10], ['a2', 'A', 0, 1], ['b1', 'B', 0.2, 5], ['b2', 'B', 0.25, 6], ['c1', 'C', 0.3, 7], ['c2', 'C', 0.35, 8]];
  atualizarSessao(e, sessao('sprint', obs));
  assert.ok(Math.abs(pilotoDe(e, 'a1').q - pilotoDe(e, 'a2').q) < 0.01);
});

test('estreante herda a nota da F3', () => {
  const e = novoEstado({ ...PADRAO, pesoF3: 1, pilotoNovo: 0.1 });
  e.f3 = { bom: { q: -0.3 } };
  assert.ok(Math.abs(pilotoDe(e, 'bom').q - -0.2) < 1e-12);
  assert.equal(pilotoDe(e, 'novo').q, 0.1);
  assert.ok(prever(e, 'bom', 'X', 'q') < prever(e, 'novo', 'X', 'q'));
});
