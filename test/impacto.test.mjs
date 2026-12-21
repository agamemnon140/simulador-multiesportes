import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarImpacto } from '../engine/impacto.mjs';
import { mulberry32 } from '../engine/rng.mjs';

// Dois jogos, três times: o jogo J1 decide quem de A e B vai aos playoffs; J2 não muda nada.
test('impacto separa a chance por resultado e só mostra quem muda', () => {
  const imp = criarImpacto(['J1', 'J2'], ['A', 'B', 'C'], ['playoffs'], 2);
  const rnd = mulberry32(1);
  for (let s = 0; s < 4000; s++) {
    const r1 = rnd() < 0.6 ? 0 : 1, r2 = rnd() < 0.5 ? 0 : 1;
    imp.resultado('J1', r1);
    imp.resultado('J2', r2);
    imp.valor(r1 === 0 ? 'A' : 'B', 'playoffs');
    if (rnd() < 0.5) imp.valor('C', 'playoffs');
    imp.fechar();
  }
  const out = imp.resumir({ participantes: { J1: ['A', 'B'], J2: ['C', 'A'] } });
  const [a, b] = out.J1.linhas;
  assert.equal(a.time, 'A');
  assert.deepEqual(a.se, [1, 0]);
  assert.deepEqual(b.se, [0, 1]);
  assert.ok(Math.abs(a.hoje - 0.6) < 0.03);
  assert.equal(out.J1.linhas.length, 2, 'C não muda com J1');
  // J2 não muda nada de verdade: o ruído não pode virar linha extra.
  assert.equal(out.J2, undefined);
});
