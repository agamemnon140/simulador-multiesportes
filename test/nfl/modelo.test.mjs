import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probElo, estadoInicial, atualizarElo, valorDeJogo, diferenca } from '../../engine/nfl/modelo.mjs';
import { prepararJogos, prepararQbs } from '../../engine/nfl/dados.mjs';
import { replay } from '../../engine/nfl/replay.mjs';

test('probabilidade do Elo é simétrica e vale 64% com 100 pontos', () => {
  assert.equal(probElo(0), 0.5);
  assert.ok(Math.abs(probElo(100) - 0.6401) < 1e-3);
  assert.ok(Math.abs(probElo(100) + probElo(-100) - 1) < 1e-12);
});

test('atualização do Elo conserva a soma dos dois times', () => {
  const e = estadoInicial();
  const j = { casa: 'KC', fora: 'BUF', neutro: false, tipo: 'REG' };
  atualizarElo(e, j, 7, diferenca(e, j));
  assert.ok(Math.abs(e.elo.KC + e.elo.BUF - 2 * e.p.media) < 1e-9);
  assert.ok(e.elo.KC > e.p.media);
});

test('valor de QB do 538 numa linha conhecida', () => {
  // 24/40, 221 jardas, 1 TD, 0 int, 2 sacks, 3 corridas para -3
  const v = valorDeJogo({ att: 40, cmp: 24, yds: 221, td: 1, int: 0, sacks: 2, car: 3, rush_yds: -3, rush_td: 0 });
  assert.ok(Math.abs(v - (-88 + 88.8 + 44.2 + 11.3 - 16 - 3.3 - 1.8)) < 1e-9);
});

test('replay da base inteira roda e o backtest fica no patamar medido', () => {
  const ler = (f) => readFileSync(new URL(`../../data/nfl/${f}`, import.meta.url), 'utf8');
  const { previsoes } = replay(prepararJogos(ler('jogos.csv')), prepararQbs(ler('qbs.csv')));
  const janela = previsoes.filter((p) => p.temporada >= 2005 && p.temporada <= 2025);
  const brier = janela.reduce((s, p) => s + (p.prob - p.res) ** 2, 0) / janela.length;
  assert.ok(brier < 0.2175, `Brier ${brier}`);
});
