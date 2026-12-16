import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probGame, probGameDe, probTiebreak, probTiebreakDe, partida, partidaDe, probPartidaRapida, ajustarPontos } from '../../engine/atp/pontos.mjs';

test('game e tie-break batem com os valores conhecidos', () => {
  assert.ok(Math.abs(probGame(0.6) - 0.7357) < 1e-4);
  assert.equal(probGameDe(0.6, 4, 0), 1);
  assert.ok(Math.abs(probGameDe(0.6, 3, 3) - 0.36 / 0.52) < 1e-12);
  assert.ok(Math.abs(probTiebreak(0.65, 0.65) - 0.5) < 1e-9);
  assert.ok(Math.abs(probTiebreakDe(0.66, 0.62) - probTiebreak(0.66, 0.62)) < 1e-9);
});

test('partida do zero bate com a conta inteira, e placares somam 1', () => {
  for (const melhorDe of [3, 5]) {
    const a = partida(0.66, 0.62, { melhorDe, tiebreakFinal: melhorDe === 5 ? 10 : 7 });
    const b = (partidaDe(0.66, 0.62, { sacaA: true }, { melhorDe }).vence + partidaDe(0.66, 0.62, { sacaA: false }, { melhorDe }).vence) / 2;
    assert.ok(Math.abs(a.vence - b) < 1e-9);
    assert.ok(Math.abs(Object.values(a.sets).reduce((s, x) => s + x, 0) - 1) < 1e-9);
  }
  assert.ok(Math.abs(partida(0.64, 0.64).vence - 0.5) < 1e-9);
});

test('placar parcial: quem está a um ponto de ganhar', () => {
  const r = partidaDe(0.64, 0.64, { setsA: 1, gamesA: 5, gamesB: 0, pontosA: 3, pontosB: 0, sacaA: true });
  assert.ok(r.vence > 0.99);
  const perdido = partidaDe(0.7, 0.6, { setsB: 1, gamesB: 6, gamesA: 6, pontosB: 6, pontosA: 0, sacaA: true });
  assert.ok(perdido.vence < 0.05 && perdido.vence > 0);
});

test('tabela rápida e ajuste à chance da mistura', () => {
  assert.ok(Math.abs(probPartidaRapida(0.66, 0.61, 3) - partida(0.66, 0.61).vence) < 2e-3);
  const [x, y] = ajustarPontos(0.66, 0.62, 0.8, 3);
  assert.ok(Math.abs(probPartidaRapida(x, y, 3) - 0.8) < 1e-6);
});
