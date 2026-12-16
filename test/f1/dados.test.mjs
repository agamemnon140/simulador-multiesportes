import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapsQuali, gapsCorrida, tipoChegada } from '../../engine/f1/dados.mjs';

test('quali: tempo do Q1 é levado à escala do Q3', () => {
  const l = (piloto, q1, q2, q3, posicao) => ({ piloto, equipe: 'x', posicao, q1_ms: q1, q2_ms: q2, q3_ms: q3 });
  const g = gapsQuali([
    l('a', 91000, 90000, 89000, 1), l('b', 91100, 90100, 89100, 2), l('c', 91200, 90200, 89300, 3),
    l('d', 91300, 90300, '', 4), l('e', 91400, '', '', 5)
  ]);
  assert.equal(g[0].gap, 0);
  assert.ok(Math.abs(g[1].gap - (89100 / 89000 - 1) * 100) < 1e-9);
  // d só tem Q2: 90300 × (89100/90100, mediana da melhora Q2→Q3)
  assert.ok(g[3].gap > g[1].gap && g[3].gap < 1);
  assert.ok(g[4].gap > g[3].gap);
});

test('corrida: volta a menos vale pela fração de voltas, mesmo com tempo', () => {
  const l = (piloto, posicao, voltas, tempo, situacao = 'Finished') =>
    ({ piloto, equipe: 'x', grid: '1', posicao, pos_texto: String(posicao), voltas, situacao, tempo_ms: tempo, volta_rapida_ms: '', pontos: '0' });
  const g = gapsCorrida([l('a', 1, 50, 5000000), l('b', 2, 50, 5010000), l('c', 3, 49, 5020000, 'Lapped'),
    { ...l('d', 4, 10, ''), pos_texto: 'R', situacao: 'Engine' }]);
  assert.equal(g[0].gap, 0);
  assert.ok(Math.abs(g[1].gap - 0.2) < 1e-9);
  assert.ok(Math.abs(g[2].gap - 1.5 / 50 * 100) < 1e-9);
  assert.equal(g[3].gap, null);
  assert.equal(g[3].tipo, 'mecanico');
});

test('tipos de chegada', () => {
  assert.equal(tipoChegada('Collision', 'R'), 'acidente');
  assert.equal(tipoChegada('Gearbox', 'R'), 'mecanico');
  assert.equal(tipoChegada('Retired', 'R'), 'abandono');
  assert.equal(tipoChegada('+1 Lap', '12'), 'chegou');
  assert.equal(tipoChegada('Did not start', 'W'), 'nao_largou');
  assert.equal(tipoChegada('Disqualified', 'D'), 'desclassificado');
});
