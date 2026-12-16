import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probElo, melhorDe5, setDeMelhorDe3, novoEstado, jogador, atualizar, probPartida, PADRAO } from '../../engine/atp/modelo.mjs';
import { tipoPlacar, enxugar, chaveDeNome } from '../../engine/atp/dados.mjs';

test('probElo é simétrica e vale 1/2 no empate', () => {
  assert.equal(probElo(0), 0.5);
  assert.ok(Math.abs(probElo(100) + probElo(-100) - 1) < 1e-12);
  assert.ok(Math.abs(probElo(100) - 0.6401) < 1e-3);
});

test('melhor de 5 favorece o favorito e mantém 1/2', () => {
  assert.ok(Math.abs(melhorDe5(0.5) - 0.5) < 1e-9);
  for (const p of [0.55, 0.7, 0.9]) assert.ok(melhorDe5(p) > p);
  const s = setDeMelhorDe3(0.7);
  assert.ok(Math.abs(s * s * (3 - 2 * s) - 0.7) < 1e-9);
});

test('K cai com a experiência e o Elo se conserva entre os dois', () => {
  const e = novoEstado(PADRAO);
  const a = jogador(e, 'a', 'A'), b = jogador(e, 'b', 'B');
  const antes = a.elo + b.elo;
  atualizar(e, a, b, { superficie: 'saibro', melhorDe: 3, nivel: 'A' });
  const ganho1 = a.elo - 1500;
  assert.ok(Math.abs(a.elo + b.elo - antes) < 1e-9);
  assert.equal(a.nSup.saibro, 1);
  assert.equal(a.sup.grama, 1500);
  for (let i = 0; i < 30; i++) atualizar(e, jogador(e, 'b'), jogador(e, 'a'), { superficie: 'duro', melhorDe: 3, nivel: 'A' });
  const c = jogador(e, 'c', 'C'), d = jogador(e, 'd', 'D');
  c.elo = a.elo; c.n = a.n; d.elo = b.elo; d.n = b.n;
  const antesC = c.elo;
  atualizar(e, c, d, { superficie: 'grama', melhorDe: 3, nivel: 'A' });
  assert.ok(ganho1 > 0 && c.elo - antesC < ganho1);
});

test('previsão mistura geral e superfície', () => {
  const e = novoEstado(PADRAO);
  const a = jogador(e, 'a'), b = jogador(e, 'b');
  a.sup.saibro = 1700;
  assert.ok(probPartida(e, a, b, 'saibro') > 0.5);
  assert.equal(probPartida(e, a, b, 'grama'), 0.5);
});

test('placar e enxugamento', () => {
  assert.equal(tipoPlacar('6-4 6-4'), 'normal');
  assert.equal(tipoPlacar('6-4 2-1 RET'), 'abandono');
  assert.equal(tipoPlacar('W/O'), 'wo');
  const l = { tourney_id: '2026-580', tourney_name: 'Australian Open', surface: 'Hard', draw_size: '128', tourney_level: 'G', indoor: 'O',
    tourney_date: '20260118', match_num: '1', winner_id: 'A', winner_name: 'X', loser_id: 'B', loser_name: 'Y', score: '6-1 6-1 6-1', best_of: '5', round: 'R128', winner_rank: '10', loser_rank: '' };
  const p = enxugar(l);
  assert.equal(p.data, '2026-01-18');
  assert.equal(p.superficie, 'duro');
  assert.equal(p.melhor_de, 5);
  assert.equal(enxugar({ ...l, tourney_level: 'C' }), null);
  assert.equal(chaveDeNome('Jiří Lehečka'), 'jiri lehecka');
});
