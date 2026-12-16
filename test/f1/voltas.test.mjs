import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../engine/rng.mjs';
import { simularCorridaVoltas, lerEstrategias } from '../../engine/f1/voltas.mjs';
import { medirParadas, estrategiasDe } from '../../engine/f1/pistas_voltas.mjs';

const pista = { voltas: 50, tempo: 90, perdaPit: 22, desgaste: 0.08, paradas: 2, rua: 0, ultrapassar: 1, scAleatorio: 0.3,
  estrategias: '1:0.5:0.45|2:0.5:0.30/0.65|3:0:0.25/0.50/0.75' };
const carros = Array.from({ length: 20 }, (_, i) => ({ ritmo: i * 0.05, grid: i, quebra: 0.05, batida: 0.04, paradaLenta: 0.1 }));

test('lê as estratégias do texto da pista', () => {
  const e = lerEstrategias(pista.estrategias);
  assert.deepEqual(e[1], { paradas: 2, chance: 0.5, janelas: [0.3, 0.65] });
  assert.equal(lerEstrategias(e), e);
});

test('estratégia sai do costume da pista e o registro não muda a corrida', () => {
  const k = { 1: 0, 2: 0, 3: 0 };
  for (let s = 1; s <= 300; s++) {
    const reg = {};
    const a = simularCorridaVoltas(carros, pista, mulberry32(s), undefined, reg);
    const b = simularCorridaVoltas(carros, pista, mulberry32(s));
    assert.deepEqual(a.ordem, b.ordem);
    reg.plano.forEach((x) => { k[x]++; });
    assert.equal(reg.voltas.length, pista.voltas);
    const fim = reg.voltas.at(-1);
    assert.deepEqual(fim.ordem, a.ordem.slice(0, a.chegaram));
    assert.equal(fim.dif[0], 0);
    const lances = reg.voltas.flatMap((v) => v.lances);
    assert.equal(lances.filter((l) => l.t === 'sc').length, a.eventos.sc);
    assert.equal(lances.filter((l) => l.t === 'quebra').length, a.eventos.quebras);
    assert.equal(lances.filter((l) => l.t === 'passa').length, a.eventos.ultrapassagens);
  }
  assert.equal(k[3], 0);
  assert.ok(Math.abs(k[1] / (k[1] + k[2]) - 0.5) < 0.05, JSON.stringify(k));
});

test('sob safety car, paradas antecipadas custam metade', () => {
  let vistas = 0;
  for (let s = 1; s <= 200; s++) {
    const reg = {};
    simularCorridaVoltas(carros, { ...pista, scAleatorio: 3 }, mulberry32(s), undefined, reg);
    for (const l of reg.voltas.flatMap((v) => v.lances)) {
      if (l.t === 'parada' && l.motivo !== 'plano' && !l.lenta) { vistas++; assert.equal(l.s, 11); }
    }
  }
  assert.ok(vistas > 50);
});

test('mede o costume de paradas e encolhe para a liga', () => {
  const corrida = (voltas, por) => ({ voltas, chegaram: Object.keys(por),
    paradas: Object.entries(por).flatMap(([p, vs]) => vs.map((v) => ({ piloto: p, volta: v, duracao_ms: 22000 }))) });
  const m = medirParadas([corrida(50, { a: [20], b: [21], c: [19], d: [15, 33], e: [1, 20] })]);
  assert.deepEqual(m.contagem, { 1: 4, 2: 1 }); // a parada na volta 1 é reparo
  assert.deepEqual(m.janelas[1][0], [0.4, 0.42, 0.38, 0.4]);
  const liga = { contagem: { 1: 50, 2: 50 }, janelas: {} };
  const e = lerEstrategias(estrategiasDe(m, liga, 5));
  assert.equal(e[0].chance, +((4 + 2.5) / 10).toFixed(3));
  assert.equal(e[0].janelas[0], 0.4);
  assert.deepEqual(e[1].janelas, [0.33, 0.67]); // pouco dado: paradas iguais
});
