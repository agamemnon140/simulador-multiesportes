import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trechosDoJogo } from '../../engine/nba/trechos.mjs';

const resumo = JSON.parse(readFileSync(new URL('./fixtures/resumo_401910077.json', import.meta.url), 'utf8'));

test('trechos cobrem o jogo inteiro e somam o placar final (PHI 119 x 103 DEN)', () => {
  const t = trechosDoJogo(resumo);
  assert.equal(t.reduce((s, x) => s + x.seg, 0), 2880);
  assert.equal(t.reduce((s, x) => s + x.pc, 0), 119);
  assert.equal(t.reduce((s, x) => s + x.pf, 0), 103);
  for (const x of t) { assert.equal(x.casa.length, 5); assert.equal(x.fora.length, 5); }
});

test('minutos de cada jogador batem com o box score', () => {
  const t = trechosDoJogo(resumo);
  const seg = {};
  for (const x of t) for (const a of [...x.casa, ...x.fora]) seg[a] = (seg[a] ?? 0) + x.seg;
  for (const tm of resumo.boxscore.players) {
    const k = tm.statistics[0].keys;
    for (const a of tm.statistics[0].athletes) {
      if (a.didNotPlay || !a.stats?.length) continue;
      assert.ok(Math.abs((seg[a.athlete.id] ?? 0) / 60 - +a.stats[k.indexOf('minutes')]) <= 1, a.athlete.displayName);
    }
  }
});
