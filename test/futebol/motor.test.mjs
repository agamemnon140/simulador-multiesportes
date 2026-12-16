import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcProbs, calcL } from '../../engine/futebol/nucleo.mjs';
import { novaForca, semear, replay, previsao } from '../../engine/futebol/forca.mjs';
import { ordenar, novaLinha, somar, jogoUnico, copiar } from '../../engine/futebol/torneio.mjs';
import { mulberry32 } from '../../engine/rng.mjs';

test('V/E/D somam 1 e o mais forte é favorito', () => {
  const p = calcProbs(1.8, 0.9);
  assert.ok(Math.abs(p.pH + p.pD + p.pA - 1) < 1e-12);
  assert.ok(p.pH > p.pA);
});

test('limites do núcleo nos gols esperados', () => {
  const { lC, lF } = calcL(3, 0.3, 0.1, 3, 2, 2);
  assert.equal(lC, 4.5);
  assert.equal(lF, 0.15);
});

test('replay: quem vence sobe, quem perde desce, e só depois da previsão', () => {
  const f = novaForca();
  semear(f, 'A', 0); semear(f, 'B', 0);
  const prev = replay([{ casa: 'A', fora: 'B', gc: 3, gf: 0 }], f, () => ({ mc: 1.3, mf: 1.1 }));
  assert.ok(Math.abs(prev[0].pH - previsao({ atk: { A: 1, B: 1 }, def: { A: 1, B: 1 } }, 'A', 'B', { mc: 1.3, mf: 1.1 }).pH) < 1e-12);
  assert.ok(f.atk.A > 1 && f.def.A < 1);
  assert.ok(f.atk.B < 1 && f.def.B > 1);
});

test('normalização pelo par: só a razão entre os dois importa', () => {
  const f = { atk: { A: 4, B: 2, C: 40, D: 20 }, def: { A: 0.5, B: 1, C: 0.05, D: 0.1 } };
  const a = previsao(f, 'A', 'B', { mc: 1.2, mf: 1.2, par: true }), b = previsao(f, 'C', 'D', { mc: 1.2, mf: 1.2, par: true });
  assert.ok(Math.abs(a.pH - b.pH) < 1e-12);
});

test('desempate da FIFA: pontos, saldo, gols e então o confronto direto', () => {
  const tab = { A: novaLinha(), B: novaLinha(), C: novaLinha(), D: novaLinha() }, h = [];
  // A e B vencem C e D e empatam com quem? A vence B; B vence C e D; A perde para D
  somar(tab, 'A', 'B', 1, 0, h); somar(tab, 'C', 'D', 0, 0, h);
  somar(tab, 'A', 'C', 0, 1, h); somar(tab, 'D', 'B', 0, 1, h);
  somar(tab, 'D', 'A', 0, 1, h); somar(tab, 'B', 'C', 1, 0, h);
  // A: 6 pts, 2–1; B: 6 pts, 2–1. Empate em pontos, saldo e gols: A venceu o confronto direto
  assert.deepEqual([tab.A.P, tab.A.GP, tab.A.GC], [6, 2, 1]);
  assert.deepEqual([tab.B.P, tab.B.GP, tab.B.GC], [6, 2, 1]);
  const ord = ordenar(['B', 'A', 'C', 'D'], tab, 'fifa', h, { A: 0.9, B: 0.1, C: 0, D: 0 });
  assert.deepEqual(ord.slice(0, 2), ['A', 'B']);
});

test('mata-mata em jogo único sempre tem vencedor', () => {
  const f = copiar({ atk: { A: 1, B: 1 }, def: { A: 1, B: 1 } }), rnd = mulberry32(1);
  for (let i = 0; i < 500; i++) {
    const r = jogoUnico(f, 'A', 'B', { mc: 1, mf: 1 }, rnd, null);
    assert.ok(r.vencedor === 'A' || r.vencedor === 'B');
  }
});
